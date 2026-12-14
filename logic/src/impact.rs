use super::*;

const G: f32 = 9.81;
const WATER_DENSITY: f32 = 1000.;
const AIR_DENSITY: f32 = 1.225;

#[derive(Clone, Default, Data)]
pub(super) struct Impact {
    pub floor: f32,
    pub settled: bool,
    pub stop: Vec2,
    pub water: bool,
    pub incident: f32,
    pitch_rate: f32,
    roll_rate: f32,
}

// Forward and lateral lever arms about the centre of gravity, and
// elevation above level ground with the landing gear down.
#[derive(Clone, Copy, Default)]
struct Contact {
    forward: f32,
    side: f32,
    height: f32,
    gear: bool,
}

impl Flight {
    fn contacts(&self) -> [Contact; 9] {
        // Match the airframe stations in deck/airliner-shapes.js. The visual
        // model pivots about the fuselage centre, not the wheel contact plane.
        let (center, belly, nose, track, main, tail, tip) = if self.jet {
            (3.27, 1.42, 14.99, 3.35, 2.37, 12.44, 3.66)
        } else {
            (2.04, 0.69, 14.39, 4.4, 1.08, 9.42, 3.95)
        };
        let (sp, cp) = (math::sin(self.pitch), math::cos(self.pitch));
        let (sr, cr) = (math::sin(self.bank), math::cos(self.bank));
        let point = |along: f32, across: f32, y: f32, gear| {
            let h = y - center;
            let up = h * cr - across * sr;
            Contact {
                forward: along * cp - up * sp,
                side: across * cr + h * sr,
                height: center + up * cp + along * sp,
                gear,
            }
        };
        let span = self.profile().half_span;
        [
            point(nose, 0., 0., true),
            point(-main, track, 0., true),
            point(-main, -track, 0., true),
            point(nose, 0., belly, false),
            point(-main, 0., belly, false),
            point(-tail, 0., belly + 0.4, false),
            point(
                self.profile().nose,
                0.,
                if self.jet { 2.986 } else { 1.19 },
                false,
            ),
            point(0., span, tip, false),
            point(0., -span, tip, false),
        ]
    }

    pub(super) fn ground_contact(&self) -> Option<bool> {
        let gear = self.gear() >= 0.95;
        self.contacts()
            .iter()
            .filter(|c| (!c.gear || gear) && self.altitude + c.height <= 0.)
            .min_by(|a, b| a.height.total_cmp(&b.height))
            .map(|c| c.gear)
    }

    pub(super) fn crash(&mut self, surface: f32) {
        self.phase = Phase::Crashed;
        self.throttle = 0.;
        self.return_turn = 0.;
        self.guided_until_height = 0.;
        self.rate_index = 0;
        self.manual_gear = Some(self.gear() >= 0.95);
        self.impact = Impact::default();
        self.speed = (self.speed * self.speed - self.vertical * self.vertical)
            .max(0.)
            .sqrt();
        if surface > 0. {
            // A wall blocks forward travel. A roof catches the vertical fall.
            let roof = self.roof(self.position);
            if roof <= self.altitude + 1. {
                self.impact.floor = roof;
            }
            if surface > self.altitude + 1. || roof == 0. {
                self.impact.incident = self.speed;
                self.speed = 0.;
            }
        }
        self.impact.water = self.impact.floor == 0. && lake::water(self.position);
        self.resolve_impact();
        // Once the controls are disabled the future trajectory is determined.
        // Predict once with the actual integrator, including secondary contacts.
        let mut prediction = self.clone();
        for _ in 0..60 * 90 {
            if prediction.speed == 0. {
                break;
            }
            prediction.skid(1. / 60.);
        }
        self.impact.stop = prediction.position;
    }

    fn roof(&self, p: Vec2) -> f32 {
        airspace::roof(p.x, p.y).max(airports::roof(p.x, p.y))
    }

    fn mass(&self) -> f32 {
        // Representative operating masses (kg), not certified performance data.
        if self.jet { 56000. } else { 26500. }
    }

    fn resolve_impact(&mut self) -> bool {
        let mass = self.mass();
        // Uniform body and wing rods about their midpoints: I = m L² / 12.
        let pitch_inertia = mass * self.profile().nose * self.profile().nose / 3.;
        let roll_inertia = mass * self.profile().half_span * self.profile().half_span / 3.;
        let contacts = self.contacts();
        let hit = &mut self.impact;
        let mut penetration = 0.0f32;
        let mut supported = false;
        for c in contacts {
            if c.gear && self.manual_gear != Some(true) {
                continue;
            }
            let depth = hit.floor - self.altitude - c.height;
            if depth < -0.001 {
                continue;
            }
            let v = self.vertical + hit.pitch_rate * c.forward - hit.roll_rate * c.side;
            let inv =
                1. / mass + c.forward * c.forward / pitch_inertia + c.side * c.side / roll_inertia;
            hit.incident = hit.incident.max(-v);
            // A strut can absorb only the work of its load over its stroke.
            // When overloaded, spend that energy, fold the gear, and let the
            // hull make its own contact rather than teleporting it down.
            let compression_work = 3.5 * mass * G * 0.42 / 3.;
            let collapse = c.gear && (hit.water || v < 0. && v * v / (2. * inv) > compression_work);
            if collapse {
                self.manual_gear = Some(false);
            } else {
                supported = true;
                penetration = penetration.max(depth);
            }
            if v >= 0. {
                continue;
            }
            let rebound = if collapse {
                -(v * v - 2. * compression_work * inv).max(0.).sqrt()
            } else if hit.water || v > -0.5 {
                0.
            } else {
                // The compliant tyres return more energy than a crushing hull.
                -v * if c.gear { 0.32 } else { 0.12 }
            };
            let impulse = (rebound - v) / inv;
            self.vertical += impulse / mass;
            hit.pitch_rate += c.forward * impulse / pitch_inertia;
            hit.roll_rate -= c.side * impulse / roll_inertia;
            // Coulomb friction is limited by normal impulse, including on the
            // first strike. Water instead resists motion through fluid drag.
            let mu = if hit.water {
                0.
            } else if c.gear {
                0.46
            } else {
                0.65
            };
            let friction = (mu * impulse).min(mass * self.speed);
            self.speed = (self.speed - friction / mass).max(0.);
            hit.pitch_rate -=
                friction * (if self.jet { 3.27 } else { 2.04 } - c.height) / pitch_inertia;
        }
        self.altitude += penetration;
        supported
    }

    pub(super) fn skid(&mut self, dt: f32) {
        let h = dt / 2.;
        for _ in 0..2 {
            let mass = self.mass();
            self.vertical -= G * h;
            let touching_water = self.impact.water && self.altitude <= 0.;
            let (density, area) = if touching_water {
                // Effective immersed area increases with pitch and bank.
                let area = 1. + self.profile().half_span * (self.pitch.abs() + self.bank.abs());
                (WATER_DENSITY, area)
            } else {
                // Effective drag area Cd*A of the disabled airframe (m²).
                (AIR_DENSITY, if self.jet { 12. } else { 8. })
            };
            // Exact velocity update for m dv/dt = -rho Cd A v |v| / 2.
            self.speed /= 1. + 0.5 * density * area * self.speed * h / mass;
            if touching_water {
                // Linear resistance from displaced water at low speed.
                self.speed /= 1. + WATER_DENSITY * self.profile().half_span * h / mass;
            }
            let next = self.position + self.forward() * (self.speed * h);
            if self.speed > 0. && self.roof(next) > self.altitude.max(0.) + 1. {
                self.speed = 0.;
            } else {
                self.position = next;
            }
            if self.impact.floor == 0. {
                self.impact.water = lake::water(self.position);
            }
            self.altitude += self.vertical * h;
            self.pitch += self.impact.pitch_rate * h;
            self.bank += self.impact.roll_rate * h;
            let supported = self.resolve_impact();
            if self.speed < 0.01 {
                self.speed = 0.;
            }
            let model = self.profile();
            let hit = &mut self.impact;
            if supported
                && self.speed == 0.
                && self.vertical.abs() < G * h
                && hit.pitch_rate.abs() * model.nose + hit.roll_rate.abs() * model.half_span < G * h
            {
                self.vertical = 0.;
                hit.settled = true;
                break;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_airborne_wreck_at_the_apex_keeps_falling() {
        let mut f = Flight::spawn(true, base(true));
        f.altitude = 100.;
        f.vertical = 1.;
        f.crash(300.);
        for _ in 0..60 {
            f.skid(1. / 60.);
            assert!(!f.impact.settled);
        }
        assert!(f.altitude < 100. && f.vertical < -8.);
    }

    #[test]
    fn first_wing_strike_obeys_impulse_and_friction_and_mirrors_the_roll() {
        // Put just one tip on the ground. At the contact, normal velocity
        // after impact should equal minus restitution times the incident speed.
        for side in [-1., 1.] {
            let mut f = Flight::spawn(true, base(true));
            f.bank = side * 0.52;
            f.speed = 50.;
            f.vertical = -6.;
            f.manual_gear = Some(false);
            let arm = 17.55 * math::cos(0.52) + (3.66 - 3.27) * math::sin(0.52);
            f.altitude = 17.55 * math::sin(0.52) - (3.66 - 3.27) * math::cos(0.52) - 3.27;
            assert_eq!(f.ground_contact(), Some(false));
            f.resolve_impact();
            let normal_delta = f.vertical + 6.;
            let tip_speed = f.vertical - side * arm * f.impact.roll_rate;
            assert!((tip_speed - 6. * 0.12).abs() < 0.001);
            assert!((50. - f.speed - 0.65 * normal_delta).abs() < 0.001);
            assert!(f.impact.roll_rate * side < 0.);
        }
    }

    #[test]
    fn nose_wheel_contact_precedes_hull_and_collapses_only_on_overload() {
        let mut f = Flight::spawn(false, base(false));
        f.pitch = -0.14;
        f.altitude = 1.97;
        f.manual_gear = Some(false);
        assert_eq!(f.ground_contact(), None);
        f.manual_gear = Some(true);
        assert_eq!(f.ground_contact(), Some(true));
        for descent in [2., 18.] {
            let mut hit = f.clone();
            hit.vertical = -descent;
            hit.resolve_impact();
            assert_eq!(hit.manual_gear, Some(descent == 2.));
            assert!(hit.impact.pitch_rate > 0.);
            let inertia_per_kg = 16.4 * 16.4 / 3.;
            let energy_lost = (descent * descent
                - hit.vertical * hit.vertical
                - inertia_per_kg * hit.impact.pitch_rate * hit.impact.pitch_rate)
                / 2.;
            assert!(energy_lost > 0.);
            if descent > 10. {
                assert!((energy_lost - 3.5 * G * 0.42 / 3.).abs() < 0.001);
            }
        }
    }

    #[test]
    fn drag_and_gravity_in_free_fall_match_the_equations_of_motion() {
        for jet in [true, false] {
            let mut f = Flight::spawn(jet, base(jet));
            f.altitude = 1000.;
            f.speed = 80.;
            for _ in 0..60 {
                f.skid(1. / 60.);
            }
            let (mass, area) = if jet { (56000., 12.) } else { (26500., 8.) };
            let expected = 1. / (1. / 80. + AIR_DENSITY * area / (2. * mass));
            assert!((f.speed - expected).abs() < 0.002);
            assert!((f.vertical + G).abs() < 0.001);
            assert!((f.altitude - (1000. - G * 0.5)).abs() < 0.05);
        }
    }

    #[test]
    fn lake_and_land_change_the_stopping_distance_for_the_same_airframe() {
        if location::REGIONAL {
            return;
        }
        let stop = |p, speed, water| {
            let mut f = Flight::spawn(true, base(true));
            f.position = p;
            f.speed = speed;
            f.vertical = -7.;
            f.crash(0.);
            assert_eq!(f.impact.water, water);
            f.impact.stop.distance(p)
        };
        let land = Vec2::new(-3930., 9300.);
        let lake = Vec2::new(2800., 2100.);
        let dry = stop(land, 70., false);
        let wet = stop(lake, 70., true);
        assert!(wet > 1. && wet < dry);
        assert!(stop(land, 100., false) > dry);
    }
}
