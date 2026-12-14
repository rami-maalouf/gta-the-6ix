use super::district::{BOUNDS, BUILDINGS, OBSTACLES, PARKING, PROPS, ROADS};
use super::location::{HEADING, START};
use exact_game::*;
use std::fmt::Write;
use std::sync::LazyLock;

#[path = "gardiner.rs"]
mod gardiner;
#[path = "places.rs"]
mod places;
#[path = "powertrain.rs"]
mod powertrain;

const CAR_RADIUS: f32 = 0.98;
const AXLE: f32 = 1.26;
const CAR_LENGTH: f32 = 2. * (AXLE + CAR_RADIUS);
const CURB_SPEED_RETAINED: f32 = 0.8;
const WALK_RADIUS: f32 = 0.35;

// road speed at redline, followed by available drive force per unit mass.
const RATIOS: [(f32, f32); 6] = [
    (13., 8.1),
    (21., 7.6),
    (29., 7.1),
    (37., 6.5),
    (45., 6.),
    (54., 5.5),
];
const IDLE: f32 = 900.;
const REDLINE: f32 = 7400.;

#[derive(Clone, Copy, Default, Data)]
struct Parked {
    position: Vec2,
    heading: f32,
    velocity: Vec2,
    spin: f32,
}

impl Parked {
    fn moving(&self) -> bool {
        self.velocity != Vec2::ZERO || self.spin != 0.
    }

    // share the normal impulse between the striker and the parked vehicle.
    // the lever arm at an off-centre contact turns part of it into yaw.
    fn shunt(&mut self, id: usize, point: Vec2, normal: Vec2, incoming: Vec2) -> f32 {
        let arm = right(point - self.position).dot(normal);
        let closing = ((self.velocity - incoming).dot(normal) + arm * self.spin).max(0.);
        if closing < 0.45 {
            return closing;
        }
        // every fourth vehicle is a heavier suv.
        let inv_mass = if id % 4 == 0 { 0.73 } else { 0.94 };
        let inv_inertia = inv_mass / 2.;
        let impulse = 1.10 * closing / (1. + inv_mass + arm * arm * inv_inertia);
        self.velocity -= normal * (impulse * inv_mass);
        self.spin = (self.spin - arm * impulse * inv_inertia).clamp(-3.5, 3.5);
        impulse
    }
}

#[derive(Resource)]
pub(super) struct Driver {
    pub position: Vec2,
    pub heading: f32,
    pub car: Vec2,
    pub car_heading: f32,
    pub walking: bool,
    pub highway: u8,
    pub steering: f32,
    pub slip: f32,
    pub impact: f32,
    pub rpm: f32,
    pub gear: i32,
    pub throttle: f32,
    pub brake: f32,
    pub broken: String,
    pub visit: places::Visit,
    motor: powertrain::Powertrain,
    knocked_down: Vec<u8>,
    // Nearby street vehicles from the renderer: centre, heading, half length.
    pub(crate) nearby: Vec<(Vec2, f32, f32)>,
    parked: Vec<Parked>,
    velocity: Vec2,
    yaw_rate: f32,
    traction: f32,
    front_load: f32,
    handbrake: f32,
    shift: f32,
    reverse_delay: f32,
    curb_reset_distance: f32,
}

impl Default for Driver {
    fn default() -> Self {
        Self {
            position: START,
            heading: HEADING,
            car: START,
            car_heading: HEADING,
            walking: false,
            highway: 0,
            steering: 0.,
            slip: 0.,
            impact: 0.,
            rpm: IDLE,
            gear: 1,
            throttle: 0.,
            brake: 0.,
            broken: String::new(),
            visit: places::Visit::default(),
            motor: powertrain::Powertrain::default(),
            knocked_down: vec![0; PROPS.len()],
            nearby: Vec::new(),
            parked: PARKING
                .iter()
                .map(|&[x, z, angle]| Parked {
                    position: Vec2::new(x, z),
                    heading: -angle,
                    ..Parked::default()
                })
                .collect(),
            velocity: Vec2::ZERO,
            yaw_rate: 0.,
            traction: 1.,
            front_load: 0.,
            handbrake: 0.,
            shift: 0.,
            reverse_delay: 0.,
            curb_reset_distance: 0.,
        }
    }
}

fn forward(heading: f32) -> Vec2 {
    Vec2::new(math::sin(heading), -math::cos(heading))
}

fn body_points(position: Vec2, heading: f32) -> [Vec2; 3] {
    let spine = forward(heading) * AXLE;
    [position - spine, position, position + spine]
}

fn right(direction: Vec2) -> Vec2 {
    Vec2::new(-direction.y, direction.x)
}

fn approach(value: f32, target: f32, step: f32) -> f32 {
    value + (target - value).clamp(-step, step)
}

impl Driver {
    // a malformed or obstructed start falls back to the regular bremner spawn.
    pub fn at_grid(grid: &str) -> Self {
        let mut driver = Self::default();
        let mut fields = grid.split(',').map(str::parse::<f32>);
        let (Some(Ok(x)), Some(Ok(z)), Some(Ok(heading)), None) =
            (fields.next(), fields.next(), fields.next(), fields.next())
        else {
            return driver;
        };
        let point = Vec2::new(x, z);
        if point.is_finite()
            && heading.is_finite()
            && on_road(point)
            && driver.body_contact(point, heading, None).is_none()
        {
            driver.position = point;
            driver.car = point;
            driver.heading = heading;
            driver.car_heading = heading;
        }
        driver
    }

    pub(crate) fn can_visit(&self, point: Vec2, car: Vec2) -> bool {
        in_district(point)
            && (4.0..=250.0).contains(&point.distance(car))
            && self.street_contact(point, WALK_RADIUS, None).is_none()
    }

    pub(crate) fn can_arrive(&self, point: Vec2, heading: f32, highway: u8) -> bool {
        if !self.visit.room.is_empty() || !in_district(point) {
            return false;
        }
        if highway != 0 {
            return gardiner::can_arrive(point, heading, highway);
        }
        // test the actual street and displaced cars, excluding the driver's
        // own car which travels with them even if they are currently walking.
        on_road(point)
            && body_points(point, heading)
                .into_iter()
                .all(|p| self.street_contact(p, CAR_RADIUS, None).is_none())
    }

    pub fn damage(&self) -> f32 {
        self.motor.damage
    }

    pub fn register_damage(&mut self, before: f32) {
        if !self.walking && self.impact > before + 0.08 {
            self.motor.damage = (self.motor.damage + (self.impact - 0.25).max(0.) * 0.54).min(1.);
        }
    }

    pub fn set_weather(&mut self, weather: &str) {
        self.traction = match weather {
            "rain" => 0.82,
            "snow" => 0.52,
            _ => 1.,
        };
    }

    pub fn forward(&self) -> Vec2 {
        forward(self.heading)
    }

    pub fn signed_speed(&self) -> f32 {
        let speed = self.velocity.length();
        if self.velocity.dot(self.forward()) < 0. {
            -speed
        } else {
            speed
        }
    }

    pub fn step(&mut self, axis: Vec2, brake: bool, interact: bool, dt: f32) -> bool {
        if interact && self.highway == 0 && self.change_mode() {
            return true;
        }
        if axis == Vec2::ZERO
            && self.velocity == Vec2::ZERO
            && self.steering == 0.
            && self.impact == 0.
            && self.throttle == 0.
            && self.brake == 0.
            && self.rpm <= IDLE
            && self.handbrake == 0.
            && self.reverse_delay == 0.
            && self.shift == 0.
            && (!brake || self.walking)
            && !self.parked.iter().any(Parked::moving)
            && (!self.walking
                || !self.visit.room.is_empty()
                || self.traffic_at(self.position).is_none())
        {
            return false;
        }

        if self.visit.room.is_empty() {
            self.advance_parked(dt);
        }
        let previous = (self.position, self.heading);
        let street = !self.walking && self.highway == 0 && self.visit.room.is_empty();
        let paved = !street || on_road(self.position);
        self.impact = (self.impact - 3. * dt).max(0.);
        if self.walking {
            self.heading += axis.x * 2.4 * dt;
            let target = if axis.y > 0. { 3.2 } else { 2. } * axis.y;
            let facing = self.forward();
            self.velocity = facing * approach(self.velocity.dot(facing), target, 14. * dt);
        } else {
            self.drive(axis, brake, paved, dt);
        }
        self.position += self.velocity * dt;
        if !self.on_highway(previous.0, dt) {
            self.resolve_contacts(previous);
            if street && paved {
                self.cross_curb(previous.0);
            }
        }
        if self.velocity.length_squared() < 0.000001 {
            self.velocity = Vec2::ZERO;
        }
        if !self.walking {
            self.car = self.position;
            self.car_heading = self.heading;
            let lateral = self.velocity.dot(right(self.forward())).abs();
            self.slip = ((lateral - 0.6) / 4.5).clamp(0., 1.);
            self.update_rpm(dt);
        }
        true
    }

    fn cross_curb(&mut self, previous: Vec2) {
        // use the resolved position so a wall that keeps us on the street
        // cannot trigger a curb hit. skimming the edge should feel like one bump.
        if !on_road(self.position) {
            if self.curb_reset_distance == 0. {
                self.velocity *= CURB_SPEED_RETAINED;
            }
            self.curb_reset_distance = CAR_LENGTH;
        } else if self.curb_reset_distance > 0. {
            self.curb_reset_distance =
                (self.curb_reset_distance - previous.distance(self.position)).max(0.);
        }
    }

    // speed hysteresis prevents rapid up-down changes near a shift point.
    fn select_gear(&mut self, along: f32, pedal: f32, dt: f32) {
        self.shift = (self.shift - dt).max(0.);
        if along.abs() < 0.1 && pedal != 0. {
            self.gear = if pedal < 0. { -1 } else { 1 };
            self.shift = 0.;
        } else if self.gear > 0 {
            let along = along / self.motor.tune().gearing;
            let i = (self.gear - 1) as usize;
            if i > 0 && along < RATIOS[i - 1].0 * 0.72 {
                self.gear -= 1;
            } else if i + 1 < RATIOS.len() && along > RATIOS[i].0 * 0.95 {
                self.gear += 1;
                self.shift = self.motor.tune().shift_time;
            }
        }
    }

    fn update_rpm(&mut self, dt: f32) {
        let limit = if self.gear < 0 {
            10.
        } else {
            RATIOS[(self.gear - 1) as usize].0 * self.motor.tune().gearing
        };
        let revs = (self.velocity.dot(self.forward()).abs() / limit).min(1.);
        let target = IDLE + (REDLINE - IDLE) * revs.max(0.16 * self.throttle);
        self.rpm = approach(self.rpm, target, 19000. * dt);
    }

    fn drive(&mut self, axis: Vec2, handbrake: bool, paved: bool, dt: f32) {
        let facing = self.forward();
        let along = self.velocity.dot(facing);
        let pace = along.abs();
        let tune = self.motor.tune();
        let fast = (pace / 38.).min(1.);
        // soften small corrections and short key presses, keeping full lock and quick release.
        let target = axis.x * (0.84 + 0.16 * axis.x.abs());
        let recenter = target == 0. || self.steering * target < 0.;
        let steer_rate = if recenter { 6.5 } else { 4.2 - 1.9 * fast };
        self.steering = approach(self.steering, target, steer_rate * dt);

        // hold the opposite pedal to brake through zero and then change direction.
        // space locks the rear independently and never selects reverse.
        let stopping = axis.y * along < 0. && pace > 0.05;
        if stopping && axis.y < 0. {
            self.reverse_delay = 0.14;
        } else if axis.y >= 0. {
            self.reverse_delay = 0.;
        } else {
            self.reverse_delay = (self.reverse_delay - dt).max(0.);
        }
        let braking = stopping || self.reverse_delay > 0.;
        self.brake = if handbrake {
            1.
        } else if braking {
            axis.y.abs()
        } else {
            0.
        };
        let pedal = if braking || handbrake { 0. } else { axis.y };
        self.select_gear(along, pedal, dt);
        self.throttle = pedal.abs();
        let rolling = 1.05;
        let drag = 0.0017;
        let speed = if self.brake > 0. {
            let force = if handbrake {
                8.8
            } else if paved {
                13.6
            } else {
                10.
            };
            approach(
                along,
                0.,
                force * tune.brakes * self.traction * self.brake * dt,
            )
        } else {
            let torque = if self.gear < 0 {
                5.6
            } else {
                RATIOS[(self.gear - 1) as usize].1
            };
            let clutch = if self.shift > 0. { 0.52 } else { 1. };
            // tyres limit launch force. once torque falls with each shift the
            // engine becomes the limit, leaving room to build speed on straights.
            let drive = torque.min(RATIOS[0].1 * self.traction);
            let engine = pedal * drive * tune.torque * (1. - 0.28 * self.motor.damage) * clutch;
            let resistance = if engine == 0. {
                rolling
            } else {
                (engine.abs() * 0.5).min(rolling)
            };
            let loss = resistance + drag * along * along;
            let gravity =
                if super::location::REGIONAL && self.highway == 0 && self.visit.room.is_empty() {
                    let p = self.position;
                    let a = p + facing * 3.;
                    let b = p - facing * 3.;
                    let grade = (super::location::terrain(a.x, a.y)
                        - super::location::terrain(b.x, b.y))
                        / 6.;
                    9.81 * grade.clamp(-0.26, 0.26)
                } else {
                    0.
                };
            approach(along + (engine - gravity) * dt, 0., loss * dt).clamp(-9., 54. * tune.gearing)
        };

        // braking loads the front tyres and sharpens turn-in. acceleration
        // shifts grip towards the rear. yaw and handbrake release both lag
        // their inputs so countersteering can catch a slide.
        let load = ((pace - speed.abs()) / (12. * dt)).clamp(-1., 1.);
        self.front_load += (load - self.front_load) * (8. * dt);
        let lock = if handbrake { (pace / 4.).min(1.) } else { 0. };
        self.handbrake = approach(self.handbrake, lock, if handbrake { 10. } else { 3.6 } * dt);
        // let a committed corner loosen the rear. small corrections, parking
        // and reversing stay planted. lifting off progressively returns grip.
        // a full diagonal stick (including w + a or d) gives about 0.67 steering.
        let turn = ((self.steering.abs() - 0.23) / (0.70 - 0.23)).clamp(0., 1.);
        let at_speed = ((speed - 7.) / 6.).clamp(0., 1.);
        let lateral = self.velocity.dot(right(facing));
        // ease into breakaway and recover grip when steering into the slide.
        let catch = ((lateral * self.steering - 0.25) / 1.75).clamp(0., 1.);
        let loosen = if paved {
            let commitment = turn * turn * (3. - 2. * turn);
            commitment
                * at_speed
                * (0.62 + 0.48 * self.throttle)
                * (1. - self.handbrake)
                * (1. - 0.72 * catch)
        } else {
            0.
        };
        // when sliding outwards, stop adding yaw before a sustained turn
        // becomes a spin. leave countersteer and deliberate rear lock alone.
        let outward = (-lateral * self.steering - 2.6).clamp(0., 1.);
        let stability = 0.32 * outward * at_speed * (1. - self.handbrake);
        let curvature = 0.235 * tune.response / (1. + 0.014 * speed * speed);
        let yaw = self.steering
            * speed
            * curvature
            * (1. - 0.38 * (1. - self.traction) * at_speed)
            * (1. + 0.12 * self.front_load + 1.1 * self.handbrake + 0.10 * loosen - stability);
        let response = 18. - 7. * self.handbrake - 4. * fast + 4. * catch;
        self.yaw_rate += (yaw - self.yaw_rate) * (response * dt);
        if speed.abs() < 0.1 {
            self.yaw_rate = 0.;
            self.front_load = 0.;
        }
        self.heading += self.yaw_rate * dt;

        // side force is limited by grip shared with acceleration and braking.
        // keep momentum in world space when the tyres saturate.
        self.velocity += facing * (speed - along);
        let side = right(self.forward());
        let grip = tune.grip * self.traction * if paved { 18.5 } else { 10.5 };
        let lateral_limit =
            grip * (1. - 0.23 * self.front_load.abs()) * (1. - 0.72 * self.handbrake);
        let damping = (if paved {
            15. / (1. + 3.15 * loosen)
        } else {
            8.
        }) * self.traction
            * (1. - 0.91 * self.handbrake);
        let correction = (self.velocity.dot(side) * damping).clamp(-lateral_limit, lateral_limit);
        self.velocity -= side * correction * dt;
    }

    // A free landing spot can still be on the far side of a post. Probe
    // the route in both directions, excluding only our own vehicle. Eight
    // steps keep the samples less than a walker's diameter apart at 3.5 m.
    fn clear_car_access(&self, offset: Vec2) -> bool {
        (1..=8).rev().all(|i| {
            let point = self.car + offset * (i as f32 / 8.);
            self.environment_contact(point, WALK_RADIUS, None).is_none()
        })
    }

    fn change_mode(&mut self) -> bool {
        if self.walking {
            let offset = self.position - self.car;
            if offset.length_squared() > 3.5 * 3.5 || !self.clear_car_access(offset) {
                return false;
            }
            self.position = self.car;
            self.heading = self.car_heading;
        } else {
            if self.velocity.length_squared() > 1.5 * 1.5 {
                return false;
            }
            let facing = self.forward();
            let door = right(facing) * 1.85;
            let end = facing * 3.;
            let Some(offset) = [-door, door, -end, end]
                .into_iter()
                .find(|&offset| self.clear_car_access(offset))
            else {
                return false;
            };
            self.position = self.car + offset;
        }
        self.walking = !self.walking;
        self.stop();
        true
    }

    pub fn stop(&mut self) {
        self.velocity = Vec2::ZERO;
        self.steering = 0.;
        self.slip = 0.;
        self.impact = 0.;
        self.rpm = if self.walking { 0. } else { IDLE };
        self.gear = 1;
        self.throttle = 0.;
        self.brake = 0.;
        self.handbrake = 0.;
        self.shift = 0.;
        self.reverse_delay = 0.;
        self.curb_reset_distance = 0.;
        self.front_load = 0.;
        self.yaw_rate = 0.;
    }

    fn break_prop(&mut self, id: usize, closing: f32, normal: Vec2) -> bool {
        self.strike_prop(id, PROPS[id][3], closing, normal)
    }

    fn strike_prop(&mut self, id: usize, mass: f32, closing: f32, normal: Vec2) -> bool {
        if closing <= 1.25 + 3. * mass || self.knocked_down[id] != 0 {
            return false;
        }
        self.knocked_down[id] = 1;
        if !self.broken.is_empty() {
            self.broken.push(';');
        }
        // keep the pre-impact velocity and the contact normal so a glancing
        // blow can deflect the pole without transferring full forward speed.
        write!(
            self.broken,
            "{id},{:.3},{:.3},{:.3},{:.3}",
            self.velocity.x, self.velocity.y, normal.x, normal.y
        )
        .unwrap();
        self.velocity += normal * (closing * 0.12 * mass);
        self.impact = self.impact.max((closing * mass / 17.).min(0.75));
        true
    }

    pub fn parked_pose(&self) -> String {
        let mut out = String::new();
        for (id, c) in self.parked.iter().enumerate() {
            let [x, z, angle] = PARKING[id];
            if c.position == Vec2::new(x, z) && c.heading == -angle {
                continue;
            }
            if !out.is_empty() {
                out.push(';');
            }
            write!(
                out,
                "{id},{:.3},{:.3},{:.5}",
                c.position.x, c.position.y, c.heading
            )
            .unwrap();
        }
        out
    }

    // dynamic cars are few and can move outside their original grid cells.
    fn street_contact(&self, p: Vec2, radius: f32, ignore: Option<usize>) -> Option<Contact> {
        let mut hit = contact(p, radius, &self.knocked_down);
        for (id, car) in self.parked.iter().enumerate() {
            if Some(id) == ignore || p.distance_squared(car.position) > 12. {
                continue;
            }
            if radius == WALK_RADIUS {
                walker_car(
                    &mut hit,
                    p - car.position,
                    car.heading,
                    CAR_LENGTH * 0.5,
                    CAR_RADIUS,
                );
                continue;
            }
            let spine = forward(car.heading) * AXLE;
            for offset in [-spine, Vec2::ZERO, spine] {
                let mut body = None;
                circle(&mut body, p - (car.position + offset), radius + CAR_RADIUS);
                if let Some(c) = body {
                    deepest(
                        &mut hit,
                        Contact {
                            parked: Some(id),
                            ..c
                        },
                    );
                }
            }
        }
        hit
    }

    fn traffic_at(&self, p: Vec2) -> Option<Contact> {
        let mut hit = None;
        for &(position, heading, half_length) in &self.nearby {
            walker_car(&mut hit, p - position, heading, half_length, 0.94);
        }
        hit
    }

    fn environment_contact(&self, p: Vec2, radius: f32, ignore: Option<usize>) -> Option<Contact> {
        if !self.visit.room.is_empty() {
            return self.room_contact(p, radius);
        }
        let mut hit = self.street_contact(p, radius, ignore);
        // Exit candidates use the pedestrian radius before walking is enabled.
        if radius == WALK_RADIUS {
            if let Some(c) = self.traffic_at(p) {
                deepest(&mut hit, c);
            }
        }
        hit
    }

    fn local_contact(&self, p: Vec2, radius: f32, ignore: Option<usize>) -> Option<Contact> {
        let mut hit = self.environment_contact(p, radius, ignore);
        if self.walking {
            if radius == WALK_RADIUS {
                walker_car(
                    &mut hit,
                    p - self.car,
                    self.car_heading,
                    CAR_LENGTH * 0.5,
                    CAR_RADIUS,
                );
            } else {
                for point in body_points(self.car, self.car_heading) {
                    circle(&mut hit, p - point, radius + CAR_RADIUS);
                }
            }
        }
        hit
    }

    fn body_contact(
        &self,
        position: Vec2,
        heading: f32,
        ignore: Option<usize>,
    ) -> Option<(Contact, Vec2)> {
        let mut best: Option<(Contact, Vec2)> = None;
        for point in body_points(position, heading) {
            if let Some(c) = self.local_contact(point, CAR_RADIUS, ignore) {
                if best.as_ref().is_none_or(|(old, _)| c.depth > old.depth) {
                    best = Some((c, point));
                }
            }
        }
        best
    }

    fn advance_parked(&mut self, dt: f32) {
        for id in 0..self.parked.len() {
            let old = self.parked[id];
            if !old.moving() {
                continue;
            }
            let mut car = old;
            car.position += car.velocity * dt;
            car.heading += car.spin * dt;
            let side = right(forward(car.heading));
            let grip_dt = self.traction * dt;
            car.velocity -= side * car.velocity.dot(side) * (1.3 * grip_dt);
            car.velocity -=
                car.velocity.normalize_or_zero() * car.velocity.length().min(4.8 * grip_dt);
            car.spin = approach(car.spin, 0., (2. + 2.5 * car.spin.abs()) * grip_dt);
            for _ in 0..4 {
                let Some((hit, point)) = self.body_contact(car.position, car.heading, Some(id))
                else {
                    break;
                };
                let incoming = car.velocity + right(point - car.position) * car.spin;
                let impulse = if let Some(other) = hit.parked {
                    self.parked[other].shunt(other, point, hit.normal, incoming)
                } else {
                    car.spin *= 0.35;
                    (-car.velocity.dot(hit.normal)).max(0.)
                };
                car.velocity += hit.normal * impulse;
                car.position += hit.normal * (hit.depth + 0.001);
            }
            // hold the last valid transform in a gap tighter than a car.
            if self
                .body_contact(car.position, car.heading, Some(id))
                .is_some()
            {
                car = Parked {
                    velocity: Vec2::ZERO,
                    spin: 0.,
                    ..old
                };
            }
            if car.velocity.length_squared() < 0.0001 {
                car.velocity = Vec2::ZERO;
            }
            self.parked[id] = car;
        }
    }

    fn resolve_contacts(&mut self, previous: (Vec2, f32)) {
        for _ in 0..4 {
            let hit = if self.walking {
                self.local_contact(self.position, WALK_RADIUS, None)
                    .map(|c| (c, self.position))
            } else {
                self.body_contact(self.position, self.heading, None)
            };
            let Some((c, point)) = hit else { return };
            let closing = (-self.velocity.dot(c.normal)).max(0.);
            if let Some(id) = c.parked.filter(|_| !self.walking) {
                let impulse = self.parked[id].shunt(id, point, c.normal, self.velocity);
                self.velocity += c.normal * impulse;
                self.position += c.normal * (c.depth + 0.001);
                self.impact = self.impact.max(((closing - 0.6) / 12.).clamp(0., 1.));
                continue;
            }
            if !self.walking {
                if c.prop
                    .is_some_and(|id| self.break_prop(id, closing, c.normal))
                {
                    continue;
                }
                self.impact = self.impact.max(((closing - 0.8) / 11.).clamp(0., 1.));
            }
            self.position += c.normal * (c.depth + 0.001);
            // keep sideways momentum on a scrape. hard hits scrub speed,
            // compress the front and give a short rebound away from the wall.
            self.velocity += c.normal * closing;
            if !self.walking && closing > 4. {
                let severity = ((closing - 4.) / 18.).min(1.);
                self.velocity *= 1. - severity * 0.28;
                self.velocity += c.normal * (severity * 1.8);
                self.yaw_rate *= 1. - severity;
                self.front_load = severity;
            }
        }
        // a turn wedged between opposing faces cannot be resolved by translation.
        (self.position, self.heading) = previous;
        self.velocity = Vec2::ZERO;
    }
}

fn segment_delta(point: Vec2, a: Vec2, b: Vec2) -> Vec2 {
    let edge = b - a;
    let t = (point - a).dot(edge) / edge.length_squared().max(0.000001);
    point - (a + edge * t.clamp(0., 1.))
}

// cache immutable map indices once. every object is filed in all grid cells
// touched by its expanded bounds, so queries visit just the current cell.
#[derive(Default)]
struct Cell {
    buildings: Vec<usize>,
    obstacles: Vec<usize>,
    props: Vec<usize>,
    roads: Vec<usize>,
}

const TILE: f32 = 36.;
const COLS: usize = ((BOUNDS[2] - BOUNDS[0]) / TILE) as usize + 1;
const ROWS: usize = ((BOUNDS[3] - BOUNDS[1]) / TILE) as usize + 1;

fn tile(x: f32, z: f32) -> (usize, usize) {
    let col = ((x - BOUNDS[0]) / TILE) as usize;
    let row = ((z - BOUNDS[1]) / TILE) as usize;
    (col.min(COLS - 1), row.min(ROWS - 1))
}

fn nearby(p: Vec2) -> &'static Cell {
    let (col, row) = tile(p.x, p.y);
    &CELLS[row * COLS + col]
}

static CELLS: LazyLock<Vec<Cell>> = LazyLock::new(|| {
    let mut cells: Vec<Cell> = (0..COLS * ROWS).map(|_| Cell::default()).collect();
    let mut add =
        |[x, z, u, v]: [f32; 4], margin: f32, id: usize, list: fn(&mut Cell) -> &mut Vec<usize>| {
            let (left, top) = tile(x - margin, z - margin);
            let (right, bottom) = tile(u + margin, v + margin);
            for row in top..=bottom {
                for col in left..=right {
                    list(&mut cells[row * COLS + col]).push(id);
                }
            }
        };
    for (id, polygon) in BUILDINGS.iter().enumerate() {
        let [x, z] = polygon[0];
        let bounds = polygon.iter().fold([x, z, x, z], |[a, b, c, d], &[x, z]| {
            [a.min(x), b.min(z), c.max(x), d.max(z)]
        });
        add(bounds, CAR_RADIUS, id, |cell| &mut cell.buildings);
    }
    for (id, &[x, z, r]) in OBSTACLES.iter().enumerate() {
        add([x, z, x, z], CAR_RADIUS + r, id, |cell| &mut cell.obstacles);
    }
    for (id, &[x, z, r, _]) in PROPS.iter().enumerate() {
        add([x, z, x, z], CAR_RADIUS + r, id, |cell| &mut cell.props);
    }
    for (id, &[x, z, u, v, width]) in ROADS.iter().enumerate() {
        add(
            [x.min(u), z.min(v), x.max(u), z.max(v)],
            width,
            id,
            |cell| &mut cell.roads,
        );
    }
    cells
});

fn driving_bounds() -> [f32; 4] {
    if super::location::REGIONAL {
        super::airports::BOUNDS
    } else {
        BOUNDS
    }
}

fn in_district(p: Vec2) -> bool {
    p.x >= BOUNDS[0] && p.y >= BOUNDS[1] && p.x <= BOUNDS[2] && p.y <= BOUNDS[3]
}

fn on_road(point: Vec2) -> bool {
    if super::location::REGIONAL && !in_district(point) {
        return true;
    }
    nearby(point).roads.iter().any(|&index| {
        let [x, z, u, v, width] = ROADS[index];
        segment_delta(point, Vec2::new(x, z), Vec2::new(u, v)).length_squared() <= width * width
    })
}

struct Contact {
    normal: Vec2,
    depth: f32,
    prop: Option<usize>,
    parked: Option<usize>,
}

fn deepest(hit: &mut Option<Contact>, c: Contact) {
    if c.depth > 0. && hit.as_ref().is_none_or(|old| c.depth > old.depth) {
        *hit = Some(c);
    }
}

fn circle(hit: &mut Option<Contact>, delta: Vec2, radius: f32) {
    if delta.length_squared() < radius * radius {
        let d = delta.length();
        let normal = if d > 0. { delta / d } else { Vec2::X };
        deepest(
            hit,
            Contact {
                normal,
                depth: radius - d,
                prop: None,
                parked: None,
            },
        );
    }
}

// Test the pedestrian disc against the full oriented vehicle body. Three
// axle discs leave gaps along the doors and at the corners of the bumpers.
fn walker_car(hit: &mut Option<Contact>, delta: Vec2, heading: f32, length: f32, width: f32) {
    if delta.length_squared() > 9. {
        return;
    }
    let along = forward(heading);
    let side = right(along);
    let x = delta.dot(side);
    let z = delta.dot(along);
    let dx = width - x.abs();
    let dz = length - z.abs();
    if dx < 0. || dz < 0. {
        let nearest = side * x.clamp(-width, width) + along * z.clamp(-length, length);
        circle(hit, delta - nearest, WALK_RADIUS);
        return;
    }
    // Moving traffic may already overlap a stationary walker. Use the nearest
    // face even at the exact centre where a radial normal is undefined.
    let (axis, offset, depth) = if dx < dz {
        (side, x, dx)
    } else {
        (along, z, dz)
    };
    deepest(
        hit,
        Contact {
            normal: if offset < 0. { -axis } else { axis },
            depth: depth + WALK_RADIUS,
            prop: None,
            parked: None,
        },
    );
}

fn footprint(hit: &mut Option<Contact>, p: Vec2, radius: f32, polygon: &[[f32; 2]]) {
    let mut a = Vec2::from_array(polygon[polygon.len() - 1]);
    let mut closest = p - a;
    let mut inside = false;
    for &vertex in polygon {
        let b = Vec2::from_array(vertex);
        let delta = segment_delta(p, a, b);
        if delta.length_squared() < closest.length_squared() {
            closest = delta;
        }
        if (a.y > p.y) != (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y) {
            inside = !inside;
        }
        a = b;
    }
    if inside {
        deepest(
            hit,
            Contact {
                normal: -closest.normalize_or_zero(),
                depth: radius + closest.length(),
                prop: None,
                parked: None,
            },
        );
    } else {
        circle(hit, closest, radius);
    }
}

fn contact(p: Vec2, radius: f32, knocked_down: &[u8]) -> Option<Contact> {
    let mut hit = None;
    let [min_x, min_z, max_x, max_z] = driving_bounds();
    for (normal, distance) in [
        (Vec2::X, p.x - min_x),
        (-Vec2::X, max_x - p.x),
        (Vec2::Y, p.y - min_z),
        (-Vec2::Y, max_z - p.y),
    ] {
        deepest(
            &mut hit,
            Contact {
                normal,
                depth: radius - distance,
                prop: None,
                parked: None,
            },
        );
    }
    if super::location::REGIONAL && !in_district(p) {
        for [x, z, w, d, _, angle] in super::location::nearby(p.x, p.y) {
            let center = Vec2::new(x, z);
            if p.distance_squared(center) > (w + d + radius) * (w + d + radius) {
                continue;
            }
            let axis = Vec2::new(math::cos(angle), math::sin(angle));
            let u = axis * (w * 0.5);
            let v = right(axis) * (d * 0.5);
            let corners = [
                center - u - v,
                center + u - v,
                center + u + v,
                center - u + v,
            ];
            footprint(&mut hit, p, radius, &corners.map(|a| a.to_array()));
        }
    }
    let cell = nearby(p);
    for &id in &cell.obstacles {
        let [x, z, r] = OBSTACLES[id];
        circle(&mut hit, p - Vec2::new(x, z), r + radius);
    }
    for &id in &cell.props {
        if knocked_down[id] != 0 {
            continue;
        }
        let [x, z, r, _] = PROPS[id];
        let mut prop = None;
        circle(&mut prop, p - Vec2::new(x, z), r + radius);
        if let Some(c) = prop {
            deepest(
                &mut hit,
                Contact {
                    prop: Some(id),
                    ..c
                },
            );
        }
    }
    for &id in &cell.buildings {
        footprint(&mut hit, p, radius, BUILDINGS[id]);
    }
    hit
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn footprint_respects_concavities_and_repeated_vertices() {
        let shape = [
            [0., 0.],
            [5., 0.],
            [5., 2.],
            [2., 2.],
            [2., 5.],
            [0., 5.],
            [0., 0.],
        ];
        let mut hit = None;
        footprint(&mut hit, Vec2::new(3., 3.), 0.5, &shape);
        assert!(hit.is_none());
        footprint(&mut hit, Vec2::new(2.25, 3.), 0.5, &shape);
        let outside = hit.unwrap();
        assert_eq!(outside.normal, Vec2::X);
        assert_eq!(outside.depth, 0.25);

        let mut inside = None;
        footprint(&mut inside, Vec2::new(1.75, 3.), 0.5, &shape);
        let inside = inside.unwrap();
        assert_eq!(inside.normal, Vec2::X);
        assert_eq!(inside.depth, 0.75);
    }

    #[test]
    fn district_limits_block_both_a_walker_and_a_car() {
        let [x, z, u, v] = driving_bounds();
        for radius in [WALK_RADIUS, CAR_RADIUS] {
            for p in [
                Vec2::new(x, 0.),
                Vec2::new(0., z),
                Vec2::new(u, 0.),
                Vec2::new(0., v),
            ] {
                assert!(contact(p, radius, &vec![0; PROPS.len()]).is_some());
            }
        }
    }

    #[test]
    fn blocked_drivers_door_uses_the_other_side() {
        // pick an empty stretch along the district edge as the map expands.
        let clear = vec![0; PROPS.len()];
        let bounds = driving_bounds();
        let at_edge = ((bounds[1] as i32 + 5)..(bounds[3] as i32 - 5))
            .map(|z| Vec2::new(bounds[0] + CAR_RADIUS + 0.1, z as f32))
            .find(|&p| {
                [p, p + Vec2::Y * AXLE, p - Vec2::Y * AXLE]
                    .iter()
                    .all(|&c| contact(c, CAR_RADIUS, &clear).is_none())
                    && contact(p + Vec2::X * 1.85, WALK_RADIUS, &clear).is_none()
            })
            .unwrap();
        let mut driver = Driver {
            position: at_edge,
            car: at_edge,
            heading: 0.,
            car_heading: 0.,
            ..Driver::default()
        };
        assert!(driver.change_mode());
        assert!(driver.position.x > at_edge.x + CAR_RADIUS);
        assert!(contact(driver.position, WALK_RADIUS, &driver.knocked_down).is_none());
        assert!(driver.change_mode());
        assert_eq!(driver.position, at_edge);
    }

    #[test]
    fn garage_pillar_blocks_reentry_even_within_reach() {
        let mut d = Driver::default();
        assert!(d.enter("garage,1"));
        // The garage's east row of pillars is 8 m from the centreline.
        let pillar = d.car + Vec2::new(8., -10.2);
        d.car = pillar + Vec2::X * 1.6;
        d.position = pillar - Vec2::X * 1.6;
        d.walking = true;
        assert!(d.local_contact(d.position, WALK_RADIUS, None).is_none());
        assert!(!d.change_mode());
        assert!(d.walking);
        d.position = d.car - Vec2::Y * 3.;
        assert!(d.change_mode());
    }

    #[test]
    fn pedestrian_cannot_walk_through_the_parked_car() {
        let mut driver = Driver::default();
        assert!(driver.change_mode());
        let offset = driver.car - driver.position;
        driver.heading = math::atan2(offset.x, -offset.y);
        for _ in 0..90 {
            driver.step(Vec2::Y, false, false, 1. / 60.);
        }
        let gap = driver.position.distance(driver.car);
        assert!(gap >= CAR_RADIUS + WALK_RADIUS && gap < 1.35);
        assert!(driver.change_mode());
        assert_eq!(driver.position, START);
    }

    #[test]
    fn walking_stops_at_rotated_traffic_and_resumes_when_clear() {
        let mut d = Driver {
            walking: true,
            car: START - forward(HEADING) * 6.,
            ..Driver::default()
        };
        let direction = d.forward();
        d.nearby.push((
            START + direction * 2.,
            HEADING + std::f32::consts::FRAC_PI_2,
            2.18,
        ));
        for _ in 0..90 {
            d.step(Vec2::Y, false, false, 1. / 60.);
        }
        assert!(((d.position - START).dot(direction) - 0.71).abs() < 0.01);
        assert_eq!(d.impact, 0.);
        d.nearby.clear();
        for _ in 0..30 {
            d.step(Vec2::Y, false, false, 1. / 60.);
        }
        assert!((d.position - START).dot(direction) > 1.5);
    }

    #[test]
    fn idle_walker_is_pushed_clear_of_incoming_traffic() {
        let mut d = Driver {
            walking: true,
            car: START - forward(HEADING) * 6.,
            nearby: vec![(START - forward(HEADING) * 2.4, HEADING, 2.18)],
            ..Driver::default()
        };
        assert!(d.step(Vec2::ZERO, false, false, 1. / 60.));
        assert!(d.traffic_at(d.position).is_none());
        assert!((d.position - START).dot(d.forward()) > 0.12);
    }

    #[test]
    fn pedestrian_disc_covers_bumper_corners_but_can_round_them() {
        let mut hit = None;
        let corner = Vec2::new(CAR_RADIUS, CAR_LENGTH * 0.5);
        walker_car(
            &mut hit,
            corner + Vec2::splat(0.26),
            0.,
            CAR_LENGTH * 0.5,
            CAR_RADIUS,
        );
        assert!(hit.is_none());
        walker_car(
            &mut hit,
            corner + Vec2::splat(0.2),
            0.,
            CAR_LENGTH * 0.5,
            CAR_RADIUS,
        );
        let c = hit.unwrap();
        assert!(c.depth > 0.06 && c.normal.x > 0.7 && c.normal.y > 0.7);
    }

    #[test]
    fn straight_line_speed_is_the_same_on_either_side_of_the_curb() {
        for vehicle in ["sedan", "gt", "track", "trail"] {
            let mut road = Driver::default();
            let mut sidewalk = Driver::default();
            for car in [&mut road, &mut sidewalk] {
                car.heading = 0.;
                car.configure(vehicle);
            }
            // isolate the drivetrain from the single impact and any obstacles.
            for _ in 0..1800 {
                road.drive(Vec2::Y, false, true, 1. / 60.);
                sidewalk.drive(Vec2::Y, false, false, 1. / 60.);
                assert_eq!(road.velocity, sidewalk.velocity, "{vehicle}");
            }
            assert_eq!(sidewalk.gear, 6);
        }
    }

    #[test]
    fn steady_acceleration_uses_all_six_gears_without_chatter() {
        // hold the contact patch on asphalt to isolate transmission behavior.
        let mut d = Driver::default();
        let mut gear = 1;
        let mut shifts = 0;
        for _ in 0..1200 {
            d.drive(Vec2::Y, false, true, 1. / 60.);
            d.update_rpm(1. / 60.);
            assert!((IDLE..=REDLINE).contains(&d.rpm));
            if d.gear != gear {
                assert_eq!(d.gear, gear + 1);
                shifts += 1;
                gear = d.gear;
            }
        }
        assert_eq!(shifts, 5);
        assert!((45.0..=54.).contains(&d.signed_speed()));
    }

    #[test]
    fn steering_softens_taps_and_partial_input_but_keeps_full_lock() {
        for sign in [-1., 1.] {
            let mut car = Driver::default();
            let mut steer = |input: f32, ticks| {
                for _ in 0..ticks {
                    car.drive(Vec2::new(sign * input, 0.), false, true, 1. / 60.);
                }
                sign * car.steering
            };
            assert!((0.38..0.45).contains(&steer(1., 6)));
            assert_eq!(steer(0., 4), 0.);
            assert!((0.21..0.23).contains(&steer(0.25, 6)));
            assert_eq!(steer(1., 15), 1.);
            assert_eq!(steer(0., 10), 0.);
        }
    }

    #[test]
    fn steering_is_tighter_at_city_speeds_and_recovers_from_a_slide() {
        fn turn(speed: f32, handbrake: bool) -> Driver {
            let mut d = Driver::default();
            d.velocity = d.forward() * speed;
            for _ in 0..25 {
                d.drive(Vec2::X, handbrake, true, 1. / 60.);
            }
            d
        }
        let city = turn(12., false);
        let highway = turn(38., false);
        assert!(city.heading - HEADING > (highway.heading - HEADING) * 1.5);
        let mut drifting = turn(15., true);
        let sideways = |d: &Driver| d.velocity.dot(right(d.forward())).abs();
        assert!(sideways(&drifting) > 3.);
        for _ in 0..45 {
            drifting.drive(Vec2::ZERO, false, true, 1. / 60.);
        }
        assert!(sideways(&drifting) < 0.2);
        assert!(drifting.signed_speed() > 4.);
    }

    #[test]
    fn countersteer_catches_a_power_slide_in_both_directions() {
        for sign in [-1., 1.] {
            let run = |counter: bool| {
                let mut car = Driver::default();
                car.velocity = car.forward() * 16.;
                for _ in 0..32 {
                    car.drive(Vec2::new(sign * 0.7, 0.7), false, true, 1. / 60.);
                }
                let steer = if counter { -sign * 0.55 } else { sign * 0.7 };
                for _ in 0..12 {
                    car.drive(Vec2::new(steer, 0.7), false, true, 1. / 60.);
                }
                car.velocity.dot(right(car.forward())).abs()
            };
            assert!(run(true) < run(false) * 0.5);
        }
    }

    #[test]
    fn powered_corners_step_out_then_find_grip_without_requiring_rear_lock() {
        let slide = |d: &Driver| d.velocity.dot(right(d.forward())).abs();
        for sign in [-1., 1.] {
            let mut car = Driver::default();
            car.velocity = car.forward() * 12.5;
            for _ in 0..30 {
                car.drive(Vec2::new(sign, 1.), false, true, 1. / 60.);
            }
            let angle = math::atan2(slide(&car), car.velocity.dot(car.forward()));
            assert!((0.095..0.19).contains(&angle), "angle {angle}");
            let mut peak: f32 = 0.;
            for _ in 0..180 {
                car.drive(Vec2::new(sign, 1.), false, true, 1. / 60.);
                peak = peak.max(slide(&car));
            }
            assert!(peak < 3.5, "peak sideways speed {peak}");
            for _ in 0..30 {
                car.drive(Vec2::ZERO, false, true, 1. / 60.);
            }
            assert!(slide(&car) < 0.2);
        }
    }

    #[test]
    fn a_bollard_gives_way_before_a_lamp_and_each_falls_once() {
        // some surveys contain no bollards. use a second slot with a known
        // bollard mass so every city exercises the same impact threshold.
        let lamp = PROPS.iter().position(|p| p[3] == 1.).unwrap();
        let bollard = (lamp + 1) % PROPS.len();
        let mut driver = Driver {
            velocity: Vec2::new(0., -3.5),
            ..Driver::default()
        };
        assert!(!driver.break_prop(lamp, 3.5, Vec2::Y));
        assert!(driver.strike_prop(bollard, 0.6, 3.5, Vec2::Y));
        assert!(!driver.strike_prop(bollard, 0.6, 3.5, Vec2::Y));
        driver.velocity = Vec2::new(2., -7.);
        assert!(driver.break_prop(lamp, 7., Vec2::Y));
        assert_eq!(
            driver.broken,
            format!("{bollard},0.000,-3.500,0.000,1.000;{lamp},2.000,-7.000,0.000,1.000")
        );
        let [x, z, _, _] = PROPS[lamp];
        assert_ne!(
            contact(Vec2::new(x, z), WALK_RADIUS, &driver.knocked_down).and_then(|c| c.prop),
            Some(lamp)
        );
    }

    #[test]
    fn a_signal_resists_a_tap_but_leaves_no_solid_pole_after_a_crash() {
        if super::super::location::REGIONAL {
            return;
        }
        let (id, &[x, z, r, _]) = PROPS
            .iter()
            .enumerate()
            .find(|(_, p)| p[3] == 1.3 && p[0] == -16.14 && p[1] == -326.5)
            .unwrap();
        let pole = Vec2::new(x, z);
        for speed in [2., 15.] {
            let mut driver = Driver {
                position: pole + Vec2::Y * (AXLE + CAR_RADIUS + r + 0.001),
                heading: 0.,
                velocity: -Vec2::Y * speed,
                ..Driver::default()
            };
            driver.step(Vec2::Y, false, false, 1. / 60.);
            if speed < 3. {
                assert!(driver.broken.is_empty());
                assert_eq!(driver.knocked_down[id], 0);
            } else {
                assert!(driver.broken.starts_with(&format!("{id},")));
                assert!(driver.velocity.y < -10.);
                assert!(contact(pole, CAR_RADIUS, &driver.knocked_down).is_none());
            }
        }
    }

    #[test]
    fn walking_and_low_speed_taps_cannot_knock_down_a_lamp() {
        let (id, &[x, z, r, _]) = PROPS.iter().enumerate().find(|(_, p)| p[3] == 1.).unwrap();
        let lamp = Vec2::new(x, z);
        for walking in [false, true] {
            let radius = if walking {
                WALK_RADIUS
            } else {
                AXLE + CAR_RADIUS
            };
            let mut d = Driver {
                walking,
                position: lamp + Vec2::Y * (radius + r + 0.001),
                heading: 0.,
                velocity: -Vec2::Y * if walking { 3.2 } else { 1. },
                ..Driver::default()
            };
            d.step(Vec2::Y, false, false, 1. / 60.);
            assert_eq!(d.knocked_down[id], 0);
            assert!(d.broken.is_empty());
            assert!(d.position.distance(lamp) >= radius + r);
        }
    }

    #[test]
    fn straight_scrape_rotates_a_car_without_forcing_it_inside_a_building() {
        if super::super::location::REGIONAL {
            return;
        }
        let mut d = Driver::default();
        assert!(d.parked_pose().is_empty());
        for (id, car) in d.parked.iter().enumerate() {
            assert!(
                d.body_contact(car.position, car.heading, Some(id))
                    .is_none(),
                "spawn {id}"
            );
        }
        for _ in 0..440 {
            d.step(Vec2::Y, false, false, 1. / 60.);
            for (id, car) in d.parked.iter().enumerate() {
                if car.position != Vec2::new(PARKING[id][0], PARKING[id][1]) {
                    assert!(
                        d.body_contact(car.position, car.heading, Some(id))
                            .is_none(),
                        "overlap {id} at {:?}",
                        car.position
                    );
                }
            }
        }
        assert!(!d.parked_pose().is_empty());
        assert!(d
            .parked
            .iter()
            .enumerate()
            .any(|(id, c)| (c.heading + PARKING[id][2]).abs() > 0.02));
        assert!(d.parked.iter().all(|c| !c.moving()));
    }

    #[test]
    fn shunts_transfer_momentum_to_the_next_car_and_stop_at_a_wall() {
        if super::super::location::REGIONAL {
            return;
        }
        let mut d = Driver::default();
        let normal = Vec2::Y;
        // two aligned cars on open ground, aimed east at the same wall as the driving test.
        d.parked = vec![
            Parked {
                position: Vec2::new(-31., -352.),
                velocity: -normal * 27.,
                ..Parked::default()
            },
            Parked {
                position: Vec2::new(-31., -357.),
                ..Parked::default()
            },
        ];
        for _ in 0..240 {
            d.advance_parked(1. / 60.);
            for (id, car) in d.parked.iter().enumerate() {
                assert!(
                    d.body_contact(car.position, car.heading, Some(id))
                        .is_none(),
                    "overlap {id} at {:?}",
                    car.position
                );
            }
        }
        assert!(d.parked[1].position.y < -369.);
        assert!(d.parked[1].position.y > -370.);
        assert!(d.parked.iter().all(|c| !c.moving()));
    }
}
