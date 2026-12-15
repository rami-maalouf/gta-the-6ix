use super::super::location::REGIONAL;
use super::*;

// the visitor keeps their own car, parked cars and broken posts across the trip.
// a separate patch of coordinates gives each level independent collision geometry.
#[derive(Default, Data)]
pub(crate) struct Visit {
    pub room: String,
    request: String,
    entry: Vec2,
    heading: f32,
    car: Vec2,
    car_heading: f32,
    walking: bool,
    lift: Vec2,
}

const GARAGE: Vec2 = Vec2::new(-8000., 0.);
const LOBBY: Vec2 = Vec2::new(-8200., 0.);
const ROOF: Vec2 = Vec2::new(-8400., 0.);
const ISLAND: Vec2 = Vec2::new(-8600., 0.);

impl Driver {
    pub(crate) fn enter(&mut self, request: &str) -> bool {
        if self.visit.request == request {
            return false;
        }
        self.visit.request = request.to_owned();
        let room = request.split(',').next().unwrap_or("");
        let origin = self.visit.room.as_str();
        if !self.walking && self.signed_speed().abs() > 1.5 {
            return false;
        }
        let here = self.position;
        let target = match (origin, room) {
            ("", "garage") if here.distance(START) < 31. => GARAGE + Vec2::Y * 15.,
            ("", "lobby") if self.walking && here.distance(START) < 31. => LOBBY + Vec2::Y * 5.,
            // a player at the helm has already made the crossing. save the
            // street pose before stepping onto the promenade without the car.
            ("", "landing") if !REGIONAL => ISLAND - Vec2::Y * 32.,
            ("", "island")
                if !REGIONAL
                    && self.walking
                    && here.distance(Vec2::new(-53.11, -1179.74)) < 65. =>
            {
                ISLAND + Vec2::Y * 24.
            }
            ("garage", "lobby") if self.walking => LOBBY + Vec2::Y * 5.,
            // step out at the observation rail for a clear view over the street.
            ("lobby", "roof") if REGIONAL => ROOF - Vec2::Y * 7.8,
            ("lobby", "roof") => ROOF + Vec2::Y * 7.,
            ("roof", "lobby") => LOBBY + Vec2::Y * 5.,
            ("lobby", "garage") => self.visit.lift,
            (_, "street") if !origin.is_empty() => self.visit.entry,
            _ => return false,
        };
        if origin.is_empty() {
            self.visit.entry = self.position;
            self.visit.heading = self.heading;
            self.visit.car = self.car;
            self.visit.car_heading = self.car_heading;
            self.visit.walking = self.walking;
            self.visit.lift = GARAGE + Vec2::new(0., -16.);
        } else if origin == "garage" && room == "lobby" {
            self.visit.lift = self.position;
        }
        self.position = target;
        if room == "street" {
            self.visit.room.clear();
            self.car = self.visit.car;
            self.car_heading = self.visit.car_heading;
            self.heading = self.visit.heading;
            self.walking = self.visit.walking;
        } else {
            self.visit.room = if room == "landing" {
                self.walking = true;
                "island".to_owned()
            } else {
                room.to_owned()
            };
            self.heading = 0.;
            if !self.walking {
                self.car = target;
                self.car_heading = 0.;
            }
        }
        self.stop();
        true
    }

    pub(super) fn room_contact(&self, p: Vec2, radius: f32) -> Option<Contact> {
        let (origin, w, d) = match self.visit.room.as_str() {
            "garage" => (GARAGE, 16., 21.),
            "lobby" => (LOBBY, 8., 7.),
            "roof" => (ROOF, 10., 10.),
            _ => (ISLAND, 65., 38.),
        };
        let point = p - origin;
        let mut hit = None;
        for (normal, distance) in [
            (Vec2::X, point.x + w),
            (-Vec2::X, w - point.x),
            (Vec2::Y, point.y + d),
            (-Vec2::Y, d - point.y),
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
        // keep solid props aligned with the rows and columns in places-models.js.
        match self.visit.room.as_str() {
            "garage" => {
                for side in [-1., 1.] {
                    for z in [-14.4, -4.8, 4.8, 14.4] {
                        circle(&mut hit, point - Vec2::new(8. * side, z), radius + 0.52);
                    }
                }
                for (side, slots) in [
                    (-1., [-5., -4., -2., 1., 2., 5.]),
                    (1., [-4., -1., 0., 2., 4., 5.]),
                ] {
                    for slot in slots {
                        let offset = point - Vec2::new(12.85 * side, slot * 3.2);
                        circle(
                            &mut hit,
                            offset - Vec2::X * offset.x.clamp(-AXLE, AXLE),
                            radius + CAR_RADIUS,
                        );
                    }
                }
            }
            "island" => {
                for side in [-1., 1.] {
                    circle(&mut hit, point - Vec2::new(5. * side, -22.), radius + 0.2);
                    for i in 0..8 {
                        circle(
                            &mut hit,
                            point - Vec2::new(7. * side, -17. + i as f32 * 7.5),
                            radius + 0.24,
                        );
                    }
                }
            }
            _ => {}
        }
        if self.walking {
            let axle = forward(self.car_heading) * AXLE;
            for offset in [-axle, Vec2::ZERO, axle] {
                circle(&mut hit, p - self.car - offset, radius + CAR_RADIUS);
            }
        }
        hit
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn garage_keeps_the_parked_car_and_pedestrian_when_they_ride_the_lift() {
        let mut d = Driver::default();
        assert!(d.enter("garage,1"));
        assert!(!d.enter("lobby,2"));
        for _ in 0..30 {
            d.step(Vec2::Y, false, false, 1. / 60.);
        }
        assert!(d.position.y < 14.5);
        d.stop();
        let parked = d.car;
        assert!(d.change_mode());
        let walk = d.position;
        assert!(d.enter("lobby,3"));
        assert!(d.enter("roof,4"));
        assert!(!d.change_mode());
        for _ in 0..480 {
            d.step(Vec2::Y, false, false, 1. / 60.);
        }
        assert!((-9.66..-9.6).contains(&d.position.y));
        assert!(d.enter("lobby,5"));
        assert!(d.enter("garage,6"));
        assert_eq!(d.position, walk);
        assert!(d.change_mode());
        assert_eq!(d.position, parked);
        assert!(d.enter("street,7"));
        assert_eq!(d.position, START);
        assert_eq!(d.heading, HEADING);
        assert!(!d.walking);
    }

    #[test]
    fn walking_from_the_street_and_back_preserves_the_parked_car() {
        let mut d = Driver::default();
        d.walking = true;
        d.position += Vec2::X * 2.3;
        let entry = d.position;
        let parked = d.car;
        assert!(d.enter("lobby,1"));
        assert!(d.enter("roof,2"));
        assert!(d.room_contact(d.position, WALK_RADIUS).is_none());
        assert!(d.enter("street,3"));
        assert_eq!(d.position, entry);
        assert_eq!(d.car, parked);
        assert!(d.walking);
        d.position += Vec2::X * 40.;
        assert!(!d.enter("lobby,4"));
    }

    #[test]
    fn pillars_and_reserved_bays_block_the_car() {
        let mut d = Driver::default();
        assert!(d.enter("garage,1"));
        assert!(
            d.body_contact(GARAGE + Vec2::new(8., 4.8), 0., None)
                .is_some()
        );
        assert!(
            d.body_contact(GARAGE + Vec2::new(12.85, 0.), 0., None)
                .is_some()
        );
        assert!(
            d.body_contact(
                GARAGE + Vec2::new(-12.85, 0.),
                std::f32::consts::FRAC_PI_2,
                None
            )
            .is_none()
        );
    }

    #[test]
    fn stepping_ashore_restores_the_original_driver_or_walker_after_the_visit() {
        for walking in [false, true] {
            let mut d = Driver::default();
            if walking {
                assert!(d.change_mode());
            }
            let start = (d.position, d.heading, d.car, d.car_heading);
            assert_eq!(d.enter("landing,1"), !REGIONAL);
            if REGIONAL {
                continue;
            }
            assert!(d.walking);
            assert_eq!(d.visit.room, "island");
            assert_eq!(d.position, ISLAND - Vec2::Y * 32.);
            assert!(d.room_contact(d.position, WALK_RADIUS).is_none());
            assert!(!d.change_mode());
            assert!(d.enter("street,2"));
            assert_eq!((d.position, d.heading, d.car, d.car_heading), start);
            assert_eq!(d.walking, walking);
        }
    }

    #[test]
    fn ferry_needs_a_walker_at_the_terminal_and_returns_to_their_car() {
        let mut d = Driver::default();
        assert!(!d.enter("island,1"));
        d.position = Vec2::new(-53.11, -1179.74);
        d.car = d.position;
        assert!(!d.enter("island,2"));
        d.walking = true;
        d.position.x += 2.;
        let start = d.position;
        let parked = d.car;
        if REGIONAL {
            assert!(!d.enter("island,3"));
            assert_eq!(d.position, start);
            assert!(d.visit.room.is_empty());
            return;
        }
        assert!(d.enter("island,3"));
        assert!(!d.enter("lobby,4"));
        assert!(!d.change_mode());
        for _ in 0..1300 {
            d.step(Vec2::Y, false, false, 1. / 60.);
        }
        assert!((-37.66..-37.6).contains(&d.position.y));
        assert!(d.enter("street,5"));
        assert_eq!(d.position, start);
        assert_eq!(d.car, parked);
        assert!(d.walking);
    }
}
