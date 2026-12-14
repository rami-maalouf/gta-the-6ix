use super::{
    airports::{self, BOUNDS, RUNWAYS},
    airspace,
    controller::Controls,
    location,
};
use exact_game::*;

const CEILING: f32 = if location::REGIONAL { 8000. } else { 1600. };
const GLIDE: f32 = 0.05236;
const FINAL_SECONDS: f32 = 20.;
const AIM_POINT: f32 = 220.;
const RATES: [(u8, &str); 6] = [
    (1, "rate1"),
    (2, "rate2"),
    (4, "rate4"),
    (8, "rate8"),
    (10, "rate10"),
    (20, "rate20"),
];

// local flight profiles are tuned for the game's scale. speeds are metres per
// second and attitudes are in radians. cruise here is the low-altitude circuit.
struct Profile {
    rotate: f32,
    stall: f32,
    approach: f32,
    cruise: f32,
    height: f32,
    power: f32,
    decel: f32,
    climb: f32,
    bank: f32,
    response: f32,
    half_span: f32,
    wing_height: f32,
    nose: f32,
}

const DASH: Profile = Profile {
    rotate: 58.,
    stall: 45.,
    approach: 60.,
    cruise: 112.,
    height: 420.,
    power: 4.1,
    decel: 4.8,
    climb: 0.205,
    bank: 0.84,
    response: 2.,
    half_span: 14.21,
    wing_height: 4.6,
    nose: 16.4,
};
const A220: Profile = Profile {
    rotate: 71.,
    stall: 52.,
    approach: 69.,
    cruise: 141.,
    height: 610.,
    power: 3.55,
    decel: 4.1,
    climb: 0.18,
    bank: 0.70,
    response: 1.45,
    half_span: 17.55,
    wing_height: 3.,
    nose: 19.35,
};

struct Runway {
    start: Vec2,
    direction: Vec2,
    length: f32,
    width: f32,
    pearson: bool,
}

impl Runway {
    fn at(index: u8) -> Self {
        let [x, z, x2, z2, width, airport] = RUNWAYS[index as usize];
        let start = Vec2::new(x, z);
        let line = Vec2::new(x2, z2) - start;
        Self {
            start,
            direction: line.normalize(),
            length: line.length(),
            width,
            pearson: airport == 1.,
        }
    }

    fn contains(&self, position: Vec2) -> bool {
        let offset = position - self.start;
        (0.0..=self.length).contains(&self.direction.dot(offset))
            && self.direction.perp_dot(offset).abs() <= self.width * 0.5
    }

    fn accepts(&self, jet: bool) -> bool {
        if jet {
            (location::REGIONAL || self.pearson) && self.length >= 1700.
        } else {
            self.length >= 1000.
        }
    }
}

// the first runway in each airport's group is the selected departure end.
fn base(jet: bool) -> u8 {
    RUNWAYS
        .iter()
        .position(|row| {
            if location::REGIONAL {
                Vec2::new(row[2] - row[0], row[3] - row[1]).length()
                    >= if jet { 1700. } else { 1000. }
            } else {
                (row[5] == 1.) == jet
            }
        })
        .expect("missing airport") as u8
}

// a flyover keeps the dropped pin and uses the closest jet-capable airport for the aircraft and runway.
fn flyover_runway(position: Vec2) -> u8 {
    let mut nearest = base(true);
    let mut distance = f32::INFINITY;
    for (i, strip) in RUNWAYS.iter().enumerate() {
        let gate = Vec2::from_array(location::GATES[strip[5] as usize]);
        let d = position.distance_squared(gate);
        if d < distance && Runway::at(i as u8).accepts(true) {
            nearest = i as u8;
            distance = d;
        }
    }
    nearest
}

// quick actions can use different strips at the same airport. explicit atlas
// selections go straight to spawn or final_approach and keep the chosen strip.
fn preferred_runways(current: u8) -> [u8; 2] {
    let airport = RUNWAYS[current as usize][5];
    location::RUNWAY_PAIRS
        .iter()
        .copied()
        .find(|pair| RUNWAYS[pair[0] as usize][5] == airport)
        .unwrap_or([current, current])
}

// these discriminants are the flight states published to the web instruments.
#[derive(Clone, Copy, Default, PartialEq, Data)]
enum Phase {
    #[default]
    Ready,
    Rolling,
    Airborne,
    Stalled,
    Landed,
    Crashed,
}

#[path = "impact.rs"]
mod impact;
#[path = "lake.rs"]
mod lake;
use impact::Impact;

#[derive(Clone, Default, Resource)]
pub(super) struct Flight {
    active: bool,
    jet: bool,
    runway: u8,
    phase: Phase,
    position: Vec2,
    altitude: f32,
    heading: f32,
    pitch: f32,
    bank: f32,
    speed: f32,
    throttle: f32,
    vertical: f32,
    departure: bool,
    guided_until_height: f32,
    return_turn: f32,
    manual_gear: Option<bool>,
    rate_index: u8,
    impact: Impact,
}

#[derive(Default, Resource)]
pub(super) struct Journey(String);

fn disembark(driver: &mut super::Driver, point: Vec2, heading: f32, walking: bool) {
    driver.walking = walking;
    driver.highway = 0;
    driver.position = point;
    driver.heading = heading;
    driver.car = point
        + if walking {
            Vec2::new(math::cos(heading), math::sin(heading)) * 2.2
        } else {
            Vec2::ZERO
        };
    driver.car_heading = heading;
    driver.stop();
}

fn inside(p: Vec2) -> bool {
    let [north, east, south, west] = BOUNDS;
    (north..south).contains(&p.x) && (east..west).contains(&p.y)
}

// contract inputs persist between ticks. consume each numbered journey only once.
pub(super) fn travel(w: &mut World, options: &super::Options) -> bool {
    let command = options.journey.as_str();
    if command == w.resource::<Journey>().0 {
        return false;
    }
    w.resource_mut::<Journey>().0 = command.to_owned();
    let mut fields = command.split(',');
    let (Some(serial), Some(mode)) = (fields.next(), fields.next()) else {
        return false;
    };
    if !location::REGIONAL && (options.holding || serial.parse::<u64>().is_err()) {
        return false;
    }
    let args: Vec<_> = fields.filter_map(|s| s.parse::<f32>().ok()).collect();
    if !args.iter().all(|v| v.is_finite()) || args.len() + 2 != command.split(',').count() {
        return false;
    }
    let next = match (mode, args.as_slice()) {
        // the launch page can select the regular departure, never arbitrary flight coordinates.
        ("bishop", [])
            if !location::REGIONAL
                && location::FLIGHT
                && w.resource::<super::Driver>().visit.room.is_empty() =>
        {
            Flight::spawn(false, base(false))
        }
        ("drive", &[x, z, h, ref layer @ ..]) if !location::REGIONAL => {
            // the gardiner crosses street-level roads. only an explicit
            // carriageway selection can place the car on its raised deck.
            let highway = match layer {
                [] | [0.] => 0,
                [1.] => 1,
                [2.] => 2,
                _ => return false,
            };
            let point = Vec2::new(x, z);
            let mut driver = w.resource_mut::<super::Driver>();
            if !driver.can_arrive(point, h, highway) {
                return false;
            }
            disembark(&mut driver, point, h, false);
            driver.highway = highway;
            Flight::default()
        }
        ("visit", &[x, z, h, wx, wz, wh]) if !location::REGIONAL => {
            let car = Vec2::new(x, z);
            let walk = Vec2::new(wx, wz);
            let mut driver = w.resource_mut::<super::Driver>();
            if !driver.can_arrive(car, h, 0) || !driver.can_visit(walk, car) {
                return false;
            }
            disembark(&mut driver, car, h, false);
            driver.walking = true;
            driver.position = walk;
            driver.heading = wh;
            Flight::default()
        }
        _ if !location::REGIONAL => return false,
        ("drive" | "walk", &[x, z, h]) if inside(Vec2::new(x, z)) => {
            disembark(
                &mut w.resource_mut::<super::Driver>(),
                Vec2::new(x, z),
                h,
                mode == "walk",
            );
            Flight::default()
        }
        ("fly" | "approach" | "taxi", &[index, kind])
            if index >= 0. && index < RUNWAYS.len() as f32 =>
        {
            let runway = index as u8;
            let jet = kind == 1.;
            let strip = Runway::at(runway);
            if !strip.accepts(jet) {
                return false;
            }
            let mut f = Flight::spawn(jet, runway);
            if mode == "approach" {
                f = Flight::final_approach(jet, runway);
            } else if mode == "taxi" {
                f.position =
                    Vec2::from_array(location::GATES[RUNWAYS[runway as usize][5] as usize]);
            }
            f
        }
        ("cruise", &[x, z, h, y]) if inside(Vec2::new(x, z)) => {
            let position = Vec2::new(x, z);
            let mut f = Flight::spawn(true, flyover_runway(position));
            f.position = position;
            f.heading = h;
            f.altitude = y
                .max(airports::roof(x, z).max(airspace::roof(x, z)) + 250.)
                .clamp(150., CEILING);
            f.phase = Phase::Airborne;
            f.throttle = 0.86;
            f.speed = f.profile().cruise;
            f
        }
        _ => return false,
    };
    w.resource_mut::<super::Driver>().stop();
    w.publish("flight", next.pose(false));
    *w.resource_mut::<Flight>() = next;
    true
}

// the ground simulation is frozen while flying, including the parked car and props.
pub(super) fn tick(w: &mut World, input: &Input, controls: &Controls) -> bool {
    let active = w.resource::<Flight>().active;
    let toggle = input.pressed("plane");
    let bishop = input.pressed("bishop");
    let pearson = input.pressed("pearson");
    if !active && !toggle && !bishop && !pearson {
        return false;
    }
    let dt = w.dt();
    if location::REGIONAL && toggle && active {
        let f = w.resource::<Flight>();
        if f.phase == Phase::Landed && f.speed < 1. {
            let [x, z, h] = location::ACCESS[RUNWAYS[f.runway as usize][5] as usize];
            disembark(
                &mut w.resource_mut::<super::Driver>(),
                Vec2::new(x, z),
                h,
                true,
            );
            drop(f);
            super::publish_position(w, w.tick_end().tick);
        }
    }
    let mut flight = w.resource_mut::<Flight>();
    let brake = controls.brake || input.held("brake");
    let [departure, arrival] = preferred_runways(flight.runway);
    if bishop || pearson {
        let runway = if location::REGIONAL && active && Runway::at(departure).accepts(pearson) {
            departure
        } else {
            base(pearson)
        };
        *flight = Flight::spawn(pearson, runway);
    } else if toggle {
        *flight = if active {
            Flight::default()
        } else {
            Flight::spawn(location::REGIONAL, base(location::REGIONAL))
        };
    } else if input.pressed("relaunch") {
        *flight = Flight::spawn(flight.jet, departure);
    } else if input.pressed("approach") {
        *flight = Flight::final_approach(flight.jet, arrival);
    } else if flight.phase == Phase::Crashed {
        if flight.impact.settled {
            return true;
        }
        flight.skid(dt);
    } else {
        let drive = controls.axes(input.stick("yoke"));
        if let Some(power) = controls.throttle {
            flight.throttle = power;
        }
        if input.pressed("gear") && flight.altitude >= 15. {
            flight.manual_gear = Some(flight.gear() < 0.5);
        }
        let pitch = if input.held("climb") || input.held("descend") {
            u8::from(input.held("climb")) as f32 - u8::from(input.held("descend")) as f32
        } else {
            controls.pitch
        };
        // steering, pitch and power return control to the pilot. looking
        // around, changing cameras and adjusting time leave the glide intact.
        if flight.guided_until_height > 0.
            && (drive != Vec2::ZERO || pitch != 0. || controls.throttle.is_some())
        {
            flight.guided_until_height = 0.;
            flight.rate_index = 0;
        }
        flight.select_rate(input, brake);
        // advance in normal physics steps so a fast frame cannot skip a roof,
        // the start of a stall or an automatic turn at the edge of the map.
        for _ in 0..flight.rate() {
            // a parked pilot can still select a rate or release the brakes.
            if flight.speed == 0. && flight.throttle == 0. && drive.y <= 0. {
                break;
            }
            flight.step(drive, pitch, brake, dt);
            if flight.phase == Phase::Crashed {
                break;
            }
            if flight.guided_until_height > 0. && flight.altitude <= flight.guided_until_height {
                flight.guided_until_height = 0.;
                flight.rate_index = 0;
                break;
            }
            if flight.rate() > flight.max_rate(brake) {
                flight.rate_index = 0;
                break;
            }
        }
        if flight.phase != Phase::Crashed && flight.altitude < 15. {
            flight.manual_gear = None;
        }
    }
    let pose = flight.pose(brake);
    w.publish("flight", pose);
    true
}

impl Flight {
    fn profile(&self) -> &'static Profile {
        if self.jet { &A220 } else { &DASH }
    }

    fn spawn(jet: bool, runway: u8) -> Self {
        let strip = Runway::at(runway);
        Self {
            active: true,
            jet,
            runway,
            position: strip.start + strip.direction * 55.,
            heading: math::atan2(strip.direction.x, -strip.direction.y),
            ..Self::default()
        }
    }

    fn final_approach(jet: bool, runway: u8) -> Self {
        let mut flight = Self::spawn(jet, runway);
        let profile = flight.profile();
        let strip = Runway::at(runway);
        let mut lead = profile.approach * FINAL_SECONDS;
        // the guided segment ends where a normal practice landing starts.
        for &(index, distance) in location::SCENIC_APPROACHES {
            if index == runway {
                flight.guided_until_height = (lead + AIM_POINT) * math::tan(GLIDE);
                lead = distance;
                break;
            }
        }
        flight.phase = Phase::Airborne;
        flight.position = strip.start - strip.direction * lead;
        flight.altitude = (lead + AIM_POINT) * math::tan(GLIDE);
        flight.speed = profile.approach;
        flight.throttle = 0.29;
        flight.pitch = 0.025;
        flight.vertical = -profile.approach * math::sin(GLIDE);
        flight
    }

    fn rate(&self) -> u8 {
        RATES[self.rate_index as usize].0
    }

    fn max_rate(&self, brake: bool) -> u8 {
        if brake || self.return_turn != 0. {
            return 1;
        }
        match self.phase {
            Phase::Airborne if self.altitude >= 65. => 20,
            // carry the runway setting through rotation, but protect low approaches.
            Phase::Airborne if self.departure => 4,
            Phase::Ready | Phase::Rolling | Phase::Landed => 4,
            _ => 1,
        }
    }

    fn select_rate(&mut self, input: &Input, brake: bool) {
        let limit = self.max_rate(brake);
        if limit == 1 {
            self.rate_index = 0;
        } else if let Some(index) = RATES
            .iter()
            .position(|&(rate, action)| rate <= limit && input.pressed(action))
        {
            self.rate_index = index as u8;
        } else if input.pressed("slower") {
            self.rate_index = self.rate_index.saturating_sub(1);
        } else if input.pressed("faster") && self.rate() < limit {
            self.rate_index += 1;
        }
    }

    fn pose(&self, brake: bool) -> String {
        if !self.active {
            return String::new();
        }
        let mut pose = format!(
            "{:.3},{:.3},{:.3},{:.5},{:.5},{:.5},{:.3},{:.4},{:.3},{},{},{},{},{:.3},{},{}",
            self.position.x,
            self.altitude,
            self.position.y,
            self.heading,
            self.pitch,
            self.bank,
            self.speed,
            self.throttle,
            self.vertical,
            self.phase as u8,
            u8::from(self.return_turn != 0.),
            u8::from(self.jet),
            self.runway,
            self.gear(),
            self.rate(),
            self.max_rate(brake),
        );
        if self.phase == Phase::Crashed {
            use std::fmt::Write;
            let delta = self.impact.stop - self.position;
            write!(
                pose,
                ",{:.3},{:.3},{},{:.3}",
                delta.x,
                delta.y,
                u8::from(self.impact.water),
                self.impact.incident
            )
            .unwrap();
        }
        pose
    }

    fn gear(&self) -> f32 {
        match self.manual_gear {
            Some(down) => u8::from(down) as f32,
            None => ((65. - self.altitude) / 24.).clamp(0., 1.),
        }
    }

    fn forward(&self) -> Vec2 {
        Vec2::new(math::sin(self.heading), -math::cos(self.heading))
    }

    fn step(&mut self, drive: Vec2, elevator: f32, brake: bool, dt: f32) {
        self.throttle = (self.throttle + drive.y * dt * 0.72).clamp(0., 1.);
        match self.phase {
            Phase::Ready | Phase::Rolling | Phase::Landed => self.roll(drive.x, brake, dt),
            Phase::Airborne | Phase::Stalled => self.fly(
                drive.x,
                elevator,
                brake || self.guided_until_height > 0.,
                dt,
            ),
            Phase::Crashed => {}
        }
    }

    fn roll(&mut self, steer: f32, brake: bool, dt: f32) {
        let model = self.profile();
        if brake {
            self.throttle = 0.;
        }
        let acceleration = if brake {
            -model.decel
        } else {
            model.power * self.throttle - 0.30 - 0.00013 * self.speed * self.speed
        };
        self.speed = (self.speed + acceleration * dt).max(0.);
        self.heading += steer * (self.speed * 0.009).min(0.16) * dt;
        self.position += self.forward() * self.speed * dt;
        let nose_up = if self.throttle > 0.55 {
            (self.speed / model.rotate - 0.90).clamp(0., 0.1)
        } else {
            0.
        };
        self.pitch += (nose_up - self.pitch) * (model.response * dt);
        let runway = Runway::at(self.runway);
        let delta = self.position - runway.start;
        let on_apron = location::REGIONAL
            && self.speed < 16.
            && (0.0..=240.).contains(&delta.dot(runway.direction))
            && (0.0..=92.).contains(&runway.direction.perp_dot(delta));
        if !runway.contains(self.position) && !on_apron {
            self.crash(0.);
        } else if self.speed >= model.rotate && self.throttle > 0.55 {
            self.phase = Phase::Airborne;
            self.departure = true;
        } else if self.phase != Phase::Landed || self.throttle > 0. {
            self.phase = if self.speed > 0. {
                Phase::Rolling
            } else {
                Phase::Ready
            };
        }
    }

    // reserve the bank-in distance and turn radius at the current airspeed.
    // lock the side of the turn until inbound, even at a head-on approach.
    fn guard_airspace(&mut self) {
        let [north, east, south, west] = BOUNDS;
        let p = self.position;
        let forward = self.forward();
        let home = Vec2::new((north + south) * 0.5, (east + west) * 0.5) - p;
        let margin = (self.speed * self.speed / 13. + self.speed * 2.5 + 340.).max(1300.);
        if self.return_turn != 0. {
            if home.normalize_or_zero().dot(forward) > 0.94 {
                self.return_turn = 0.;
            }
        } else if (p.x < north + margin && forward.x < 0.)
            || (p.x > south - margin && forward.x > 0.)
            || (p.y < east + margin && forward.y < 0.)
            || (p.y > west - margin && forward.y > 0.)
        {
            self.return_turn = forward.perp_dot(home).signum();
        }
    }

    fn fly(&mut self, steer: f32, elevator: f32, brake: bool, dt: f32) {
        let model = self.profile();
        self.guard_airspace();
        let returning = self.return_turn != 0.;
        if returning {
            self.throttle = self.throttle.max(0.8);
        }
        let approach = brake && !returning;
        if elevator != 0. || approach || self.throttle < 0.55 || self.altitude >= model.height - 1.
        {
            self.departure = false;
        }

        // a coordinated turn trades vertical lift for lateral acceleration.
        // as load increases, a banked wing stalls sooner.
        let stall_speed = model.stall / math::cos(self.bank).sqrt();
        let stalled = self.speed < stall_speed + if self.phase == Phase::Stalled { 3. } else { 0. };
        self.phase = if stalled {
            Phase::Stalled
        } else {
            Phase::Airborne
        };
        let bank = if stalled {
            0.
        } else if returning {
            self.return_turn * 0.98
        } else {
            steer * model.bank
        };
        // keep the wingtips out of the pavement as the wheels leave the ground.
        let bank_limit = (self.altitude * 0.055 + 0.10).min(1.);
        self.bank += (bank.clamp(-bank_limit, bank_limit) - self.bank) * model.response * dt;
        self.heading += 9.81 * math::tan(self.bank) / self.speed.max(model.stall) * dt;

        // flare above the runway. the approach attitude is slightly nose-up
        // despite the descending flight path.
        let flare = ((10. - self.altitude) / 10.).clamp(0., 1.);
        let glide = approach && !stalled && elevator == 0.;
        let target = if stalled {
            -0.24
        } else if returning || self.departure {
            ((model.height - self.altitude) * 0.0024).clamp(0., model.climb)
        } else if glide {
            -GLIDE + 0.035 * flare
        } else {
            elevator * 0.29
        };
        let climb = target.min(((CEILING - self.altitude) * 0.003).max(0.));
        let response = model.response * dt;
        let attitude = if glide { 0.025 + 0.055 * flare } else { climb };
        self.pitch += (attitude - self.pitch) * response;
        let vertical = self.speed * math::sin(climb) - if stalled { 3.5 } else { 0. };
        self.vertical += (vertical - self.vertical) * response;

        if approach {
            self.throttle = 0.29 * (1. - flare);
            let correction = model.approach - self.speed;
            self.speed += correction.clamp(-model.decel * dt, model.power * dt);
        } else {
            let fraction = self.speed / model.cruise;
            let drag = 0.40 + (model.power - 0.40) * fraction * fraction + 0.6 * self.bank.abs();
            let acceleration =
                model.power * self.throttle - drag - 6.2 * self.vertical / self.speed;
            self.speed =
                (self.speed + acceleration * dt).clamp(model.stall * 0.7, model.cruise * 1.25);
        }
        let horizontal = (self.speed * self.speed - self.vertical * self.vertical)
            .max(0.)
            .sqrt();
        self.position += self.forward() * (horizontal * dt);
        self.altitude = (self.altitude + self.vertical * dt).clamp(0., CEILING);
        if let Some(surface) = self.impact_surface() {
            self.crash(surface);
        } else if self.altitude < 25. && self.vertical <= 0. {
            if let Some(gear) = self.ground_contact() {
                if gear && self.pitch >= -0.04 {
                    self.touch_down(stalled);
                } else {
                    self.crash(0.);
                }
            }
        }
    }

    // runway identity follows a successful landing, including an arrival on
    // the reciprocal heading or a dash flight between the two airports.
    fn touch_down(&mut self, stalled: bool) {
        if !stalled
            && self.bank.abs() < 0.17
            && self.vertical > -5.
            && self.speed < self.profile().approach + 12.
        {
            for i in 0..RUNWAYS.len() {
                let strip = Runway::at(i as u8);
                let alignment = self.forward().dot(strip.direction);
                if strip.accepts(self.jet)
                    && strip.contains(self.position)
                    && alignment.abs() > 0.97
                {
                    self.phase = Phase::Landed;
                    self.altitude = 0.;
                    self.runway = i as u8;
                    self.heading = math::atan2(strip.direction.x, -strip.direction.y)
                        + if alignment < 0. {
                            std::f32::consts::PI
                        } else {
                            0.
                        };
                    self.throttle = 0.;
                    self.vertical = 0.;
                    self.bank = 0.;
                    return;
                }
            }
        }
        self.crash(0.);
    }

    fn impact_surface(&self) -> Option<f32> {
        let model = self.profile();
        let [half_span, wing_root, rise, half_length, center] = if self.jet && location::REGIONAL {
            let airport = RUNWAYS[self.runway as usize][5] as usize;
            location::JET_DIMENSIONS[airport]
        } else {
            [model.half_span, model.wing_height, 0., model.nose, 2.]
        };
        let nose = self.forward();
        let across = Vec2::new(-nose.y, nose.x) * math::cos(self.bank);
        let drop = math::sin(self.bank);
        let hits = |p: Vec2, height: f32| {
            let floor = airspace::roof(p.x, p.y).max(airports::roof(p.x, p.y));
            (floor > 0. && height <= floor).then_some(floor)
        };
        if let Some(floor) = hits(self.position, self.altitude) {
            return Some(floor);
        }
        for i in 1..=7 {
            let fraction = i as f32 / 7.;
            for sign in [-1., 1.] {
                let span = sign * half_span * fraction;
                let wing = self.position + span * across;
                let height = self.altitude + wing_root + rise * fraction - span * drop;
                if let Some(floor) = hits(wing, height) {
                    return Some(floor);
                }
                let along = sign * half_length * fraction;
                let body = self.position + along * nose;
                if let Some(floor) =
                    hits(body, self.altitude + center + along * math::sin(self.pitch))
                {
                    return Some(floor);
                }
            }
        }
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_low_pass_intersects_the_tower_and_the_airport_control_building() {
        if location::REGIONAL {
            let [x, z] = super::super::district::BUILDINGS
                .iter()
                .filter_map(|face| face.first().copied())
                .find(|[x, z]| airspace::roof(*x, *z) > 5.)
                .expect("missing district skyline");
            let mut flight = Flight::final_approach(false, base(false));
            flight.position = Vec2::new(x, z);
            flight.altitude = 4.;
            assert!(flight.impact_surface().is_some());
            return;
        }
        for (x, z, height) in [(-209., -357., 300.), (1147., 610., 20.)] {
            let mut flight = Flight::final_approach(false, base(false));
            flight.position = Vec2::new(x, z);
            flight.altitude = height;
            flight.step(Vec2::ZERO, 0., false, 1. / 60.);
            assert!(flight.phase == Phase::Crashed, "{}", flight.pose(false));
            let point = flight.position;
            assert_eq!(flight.speed, 0.);
            assert!(flight.altitude <= height);
            for _ in 0..720 {
                flight.skid(1. / 60.);
                assert_eq!(flight.position, point);
                assert!(
                    flight.altitude + if flight.jet { 3.27 } else { 2.04 } >= flight.impact.floor
                );
                if flight.impact.settled {
                    break;
                }
            }
            assert!(flight.impact.settled);
            assert_eq!(flight.vertical, 0.);
        }
    }

    #[test]
    fn reciprocal_touchdowns_select_the_new_runway_and_exclude_unsuitable_strips() {
        for jet in [false, true] {
            for index in 0..RUNWAYS.len() as u8 {
                let strip = Runway::at(index);
                let mut flight = Flight::final_approach(jet, base(jet));
                flight.position = strip.start + strip.direction * (strip.length - 230.);
                flight.altitude = 0.005;
                flight.heading = math::atan2(-strip.direction.x, strip.direction.y);
                flight.step(Vec2::ZERO, 0., true, 1. / 60.);
                let suitable = if location::REGIONAL {
                    strip.accepts(jet)
                } else {
                    index >= 2 || (index == 0 && !jet)
                };
                if suitable {
                    assert!(
                        flight.phase == Phase::Landed,
                        "{index} {}",
                        flight.pose(true)
                    );
                    assert_eq!(flight.runway, index);
                    assert!(flight.forward().dot(strip.direction) < -0.999);
                } else {
                    assert!(
                        flight.phase == Phase::Crashed,
                        "{index} {}",
                        flight.pose(true)
                    );
                }
            }
        }
    }
}
