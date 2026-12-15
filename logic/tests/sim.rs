use exact_game::{Args, Sim, Transform, Value};
use toronto_drive_logic::{Options, TorontoDrive};

type Game = Sim<TorontoDrive>;

fn game() -> Game {
    Sim::new(Options::default()).unwrap()
}

fn conditions(weather: &str) -> Options {
    Options {
        weather: weather.into(),
        ..Options::default()
    }
}

// exercise the exact values consumed by the deck rather than private state.
fn pose(game: &Game) -> [f32; 15] {
    let value = game.world().published("pose").unwrap();
    let fields: Vec<f32> = value
        .as_str()
        .unwrap()
        .split(',')
        .map(|v| v.parse().unwrap())
        .collect();
    fields.try_into().unwrap()
}

fn interact(game: &mut Game) {
    game.tap("KeyE");
    game.run(34.);
}

#[test]
fn pause_preserves_motion_without_advancing_the_clock_or_replaying_input() {
    let mut game = game();
    game.key_down("KeyW");
    game.run(1300.);
    let driving = pose(&game);
    assert!(driving[7] > 5.);
    let tick = game.world().tick();
    let mut options = Options {
        paused: true,
        ..Options::default()
    };
    game.bind(&options.values(), None).unwrap();
    game.key_up("KeyW");
    game.run(5000.);
    assert_eq!(game.world().tick(), tick);
    assert_eq!(pose(&game), driving);
    options.paused = false;
    game.bind(&options.values(), None).unwrap();
    game.run(100.);
    assert_eq!(game.world().tick(), tick + 6);
    let resumed = pose(&game);
    assert_ne!(resumed[0..2], driving[0..2]);
    assert!(resumed[7] > 0. && resumed[7] < driving[7]);
    assert_eq!(resumed[13], 0.);
}

#[test]
fn grid_hold_accepts_throttle_only_after_release_and_retry_resets_the_car() {
    let mut game = game();
    let mut options = Options {
        grid: "9,-333,0.98".into(),
        holding: true,
        weather: "snow".into(),
        ..Options::default()
    };
    game.bind(&options.values(), None).unwrap();
    let start = pose(&game);
    assert_eq!(&start[..6], &[9., -333., 0.98, 9., -333., 0.98]);
    game.key_down("KeyW");
    game.tap("KeyE");
    game.run(3000.);
    assert_eq!(pose(&game), start);
    options.holding = false;
    game.bind(&options.values(), None).unwrap();
    assert_eq!(game.world().tick(), 180);
    game.run(700.);
    game.key_up("KeyW");
    let launch = pose(&game);
    assert!(launch[0] > 9.4 && launch[1] < -333.);
    assert!((1.5..3.).contains(&launch[7]), "{launch:?}");
    options.holding = true;
    game.bind(&options.values(), None).unwrap();
    game.run(1000.);
    let stopped = pose(&game);
    assert_eq!(&stopped[..6], &launch[..6]);
    assert_eq!(stopped[7], 0.);
    options.holding = false;
    game.bind(&options.values(), None).unwrap();
    game.run(200.);
    assert_eq!(&pose(&game)[..6], &stopped[..6]);
    options.restart = true;
    game.bind(&options.values(), None).unwrap();
    assert_eq!(game.world().tick(), 0);
    assert_eq!(pose(&game), start);
    options.grid.clear();
    game.bind(&options.values(), None).unwrap();
    assert_eq!(&pose(&game)[..3], &[21.745, -268.604, -0.47884]);
}

#[test]
fn bad_grids_cannot_move_the_car_into_a_wall_or_outside_the_district() {
    let original = pose(&game());
    for grid in [
        "invalid",
        "9,-333,NaN",
        "-30000,-30000,0",
        "30,-300,0,0",
        "0,-190,0",
    ] {
        let attempt = Sim::new(Options {
            grid: grid.into(),
            ..Options::default()
        })
        .unwrap();
        assert_eq!(pose(&attempt), original, "{grid}");
    }
}

#[test]
fn madison_avenue_curb_costs_one_fifth_then_full_throttle_recovers() {
    // a shallow approach with 53 m of road and a clear run beyond its edge.
    let mut car = Game::new(Options {
        grid: "-3397.133,1037.198,1.242283".into(),
        vehicle: "gt".into(),
        ..Options::default()
    })
    .unwrap();
    car.key_down("KeyW");
    let mut previous = 0.;
    let mut bumps = 0;
    for _ in 0..440 {
        car.run(17.);
        let p = pose(&car);
        let speed = p[7] * 3.6;
        assert_eq!(p[10], 0., "a curb is not a crash");
        if speed < previous - 2. {
            bumps += 1;
            assert!((98.0..102.).contains(&previous), "approach {previous}");
            assert!((speed - previous * 0.8).abs() < 1., "exit {speed}");
        }
        previous = speed;
    }
    assert_eq!(bumps, 1);
    assert!(previous > 125., "recovered to {previous} km/h");
}

#[test]
fn live_weather_preserves_momentum_and_changes_launch_and_stopping_distance() {
    fn measure(weather: &str) -> (f32, f32) {
        let mut start = Sim::new(conditions(weather)).unwrap();
        start.hold("KeyW", 1300.);
        let speed = pose(&start)[7];

        // take the same dry run-up for every braking test. change the road
        // under a moving car and measure distance to the first full stop.
        let mut car = game();
        car.hold("KeyW", 1300.);
        let before = pose(&car);
        let ticks = car.world().tick();
        car.bind(&conditions(weather).values(), None).unwrap();
        assert_eq!(pose(&car), before);
        assert_eq!(car.world().tick(), ticks);
        car.key_down("KeyS");
        for _ in 0..120 {
            car.run(17.);
            let p = pose(&car);
            if p[7] == 0. {
                assert_eq!(p[10], 0.);
                return (speed, (p[0] - before[0]).hypot(p[1] - before[1]));
            }
        }
        panic!("car did not stop in {weather}");
    }
    let dry = measure("clear");
    let wet = measure("rain");
    let snow = measure("snow");
    assert_eq!(measure("overcast"), dry);
    assert!(dry.0 > wet.0 && wet.0 > snow.0 && snow.0 > dry.0 * 0.35);
    assert!(
        (1.15..1.35).contains(&(wet.1 / dry.1)),
        "{wet:?} vs {dry:?}"
    );
    assert!(
        (1.7..2.2).contains(&(snow.1 / dry.1)),
        "{snow:?} vs {dry:?}"
    );
}

#[test]
fn snow_widens_a_powered_slide_but_releases_on_straightening() {
    let corner = |weather: &str| {
        let mut car = game();
        car.key_down("KeyW");
        car.run(1800.);
        car.bind(&conditions(weather).values(), None).unwrap();
        car.hold("KeyA", 500.);
        let turn = pose(&car);
        car.key_up("KeyW");
        car.run(850.);
        assert!(pose(&car)[9] < 0.1);
        assert_eq!(turn[10], 0.);
        turn[9]
    };
    let dry = corner("clear");
    let wet = corner("rain");
    let snow = corner("snow");
    assert!(
        dry < wet && wet < snow && snow < 0.98,
        "slip {dry} {wet} {snow}"
    );
}

#[test]
fn bremner_start_and_free_steering_in_both_directions() {
    for (key, sign) in [("KeyA", -1.), ("ArrowRight", 1.)] {
        let mut game = game();
        let start = pose(&game);
        assert_eq!(&start[..3], &[21.745, -268.604, -0.47884]);
        assert_eq!(&start[..3], &start[3..6]);
        assert_eq!(&start[6..11], &[0.; 5]);
        assert_eq!(&start[11..], &[900., 1., 0., 0.]);

        game.key_down("ArrowUp");
        game.run(1000.);
        let straight = pose(&game);
        assert!(straight[1] < start[1] - 2.);
        assert_eq!(straight[2], start[2]);
        game.hold(key, 700.);
        let turn = pose(&game);
        assert!((turn[2] - start[2]) * sign > 0.2, "{turn:?}");
        assert!(turn[8] * sign > 0.5);
        assert_eq!(&turn[..3], &turn[3..6]);
        game.key_up("ArrowUp");
        game.run(300.);
        let coasting = pose(&game);
        assert_eq!(coasting[8], 0.);
        assert!(coasting[7] > 0. && coasting[7] < turn[7]);
        assert!((coasting[2] - start[2]) * sign > 0.2);
    }
}

#[test]
fn combined_steering_and_throttle_give_a_small_recoverable_slide() {
    // exact normalizes simultaneous directional keys to a circular stick.
    // use the actual key path to verify the feel of a powered corner.
    fn corner(run_up: f64, handbrake: bool) -> ([f32; 15], [f32; 15]) {
        let mut game = game();
        game.key_down("KeyW");
        game.run(run_up);
        if handbrake {
            game.key_down("Space");
        }
        game.hold("KeyA", 500.);
        let turn = pose(&game);
        game.key_up("KeyW");
        if handbrake {
            game.key_up("Space");
        }
        game.run(550.);
        (turn, pose(&game))
    }
    let (slow, _) = corner(550., false);
    let (powered, straight) = corner(1800., false);
    let (locked, _) = corner(1800., true);
    assert!(slow[9] < 0.1);
    assert!((0.2..0.5).contains(&powered[9]), "{powered:?}");
    assert_eq!(powered[10], 0.);
    assert!(straight[9] < 0.09);
    assert!(locked[9] > powered[9] + 0.2);
}

#[test]
fn brake_before_reverse_and_report_unsigned_kmh() {
    let mut game = game();
    game.hold("KeyW", 1000.);
    let moving = pose(&game);
    interact(&mut game);
    assert_eq!(pose(&game)[6], 0., "do not eject a moving driver");
    game.key_down("KeyS");
    game.run(250.);
    let braking = pose(&game);
    assert!(braking[7] > 0. && braking[7] < moving[7]);
    assert_eq!(&braking[12..], &[1., 0., 1.]);
    game.run(1400.);
    let reversing = pose(&game);
    assert!(reversing[7] < -2.);
    assert_eq!(&reversing[12..], &[-1., 1., 0.]);
    assert!(reversing[1] > braking[1]);
    let kmh = game
        .world()
        .published("speed")
        .unwrap()
        .as_number()
        .unwrap();
    assert_eq!(kmh, (-reversing[7] * 3.6).round() as f64);
    game.key_up("KeyS");
    game.hold("Space", 1500.);
    assert_eq!(pose(&game)[7], 0.);
}

#[test]
fn handbrake_turn_slides_and_recovers_without_auto_reverse() {
    let mut game = game();
    game.hold("KeyW", 1500.);
    game.key_down("KeyD");
    game.key_down("Space");
    game.run(450.);
    let drift = pose(&game);
    assert!(drift[9] > 0.3 && drift[9] <= 1., "{drift:?}");
    assert!(drift[7] > 0.);
    game.key_up("KeyD");
    game.run(1500.);
    let stopped = pose(&game);
    assert_eq!(stopped[7], 0.);
    assert_eq!(stopped[9], 0.);
    game.run(500.);
    assert_eq!(stopped, pose(&game));
}

#[test]
fn walk_turn_and_reenter_only_near_the_parked_car() {
    let mut game = game();
    let car = pose(&game);
    interact(&mut game);
    let outside = pose(&game);
    assert_eq!(outside[6], 1.);
    assert_eq!(&outside[11..], &[0., 1., 0., 0.]);
    assert_ne!(&outside[..2], &car[..2]);
    assert_eq!(&outside[3..6], &car[..3]);
    assert_eq!(game.get::<Transform>("camera").unwrap().position.y, 1.68);

    game.hold("KeyW", 2400.);
    interact(&mut game);
    let away = pose(&game);
    assert_eq!(away[6], 1.);
    assert_eq!(&away[3..6], &car[..3]);
    assert!(away[1] < outside[1] - 3.);
    game.hold("KeyS", 2400.);
    game.hold("ArrowLeft", 350.);
    assert!(pose(&game)[2] < outside[2] - 0.5);
    interact(&mut game);
    assert_eq!(pose(&game), car);
    assert_eq!(game.get::<Transform>("camera").unwrap().position.y, 1.55);
}

#[test]
fn running_needs_forward_input_and_eases_back_to_walking_or_reverse() {
    for key in ["ShiftLeft", "ShiftRight", "Space"] {
        let mut g = game();
        interact(&mut g);
        let start = pose(&g);
        g.hold(key, 200.);
        assert_eq!(pose(&g), start);
        g.key_down("KeyW");
        g.run(350.);
        assert_eq!(pose(&g)[7], 1.8);
        g.key_down(key);
        g.run(150.);
        assert!((2.5..4.).contains(&pose(&g)[7]));
        g.run(350.);
        assert_eq!(pose(&g)[7], 5.6);
        g.key_up(key);
        g.run(100.);
        assert!((3.5..4.5).contains(&pose(&g)[7]));
        g.run(200.);
        assert_eq!(pose(&g)[7], 1.8);
        g.key_up("KeyW");
        g.key_down(key);
        g.key_down("KeyS");
        g.run(50.);
        assert!((0.5..1.5).contains(&pose(&g)[7]));
        g.run(350.);
        assert_eq!(pose(&g)[7], -1.4);
        g.key_up("KeyS");
        g.run(200.);
        assert_eq!(pose(&g)[7], 0.);
        assert_eq!(&pose(&g)[3..7], &start[3..7]);
    }
}

#[test]
fn controller_run_scales_with_the_stick_and_shift_does_not_brake_a_car() {
    let mut g = game();
    g.key_down("ShiftLeft");
    g.hold("KeyW", 800.);
    let mut regular = game();
    regular.hold("KeyW", 800.);
    assert_eq!(pose(&g), pose(&regular));

    let mut g = game();
    interact(&mut g);
    let heading = pose(&g)[2];
    let mut options = Options {
        controller: "0.5,0.5,0,1,".into(),
        ..Options::default()
    };
    g.bind(&options.values(), None).unwrap();
    g.run(500.);
    let turn = pose(&g);
    assert_eq!(turn[7], 2.8);
    assert!((0.5..0.6).contains(&(turn[2] - heading)));
    options.controller.clear();
    g.bind(&options.values(), None).unwrap();
    g.run(300.);
    assert_eq!(pose(&g)[7], 0.);
    interact(&mut g);
    assert_eq!(pose(&g)[6], 0.);
}

#[test]
fn steering_and_momentum_survive_a_save_round_trip() {
    for weather in ["clear", "rain", "snow"] {
        let mut first: Game = Sim::new(conditions(weather)).unwrap();
        first.key_down("KeyW");
        first.run(850.);
        first.key_down("KeyD");
        first.run(150.);
        let save = first.save().unwrap();
        let mut restored = Sim::new(conditions(weather)).unwrap();
        restored.restore(&save).unwrap();
        for sim in [&mut first, &mut restored] {
            sim.run(400.);
            sim.key_up("KeyD");
            sim.key_up("KeyW");
            sim.hold("Space", 850.);
        }
        assert_eq!(pose(&first), pose(&restored));
        assert_eq!(first.world().hash(), restored.world().hash());
    }
}

#[test]
fn turn_from_bremner_onto_rees_street() {
    let mut game = game();
    game.hold("KeyW", 1400.);
    game.hold("KeyA", 300.);
    game.hold("KeyW", 700.);
    game.run(2600.);
    game.hold("KeyD", 1700.);
    game.hold("KeyW", 1900.);

    // across the intersection, within a lane of the rees street centreline.
    let end = pose(&game);
    assert!(
        (end[0] - 9.).abs() < 3. && (end[1] + 333.).abs() < 3.,
        "{end:?}"
    );
    assert!((end[2] - 0.98).abs() < 0.15 && end[7] > 12.);
}

#[test]
fn straight_ahead_grazes_parked_cars_then_stops_at_a_building() {
    let mut game = game();
    game.key_down("KeyW");
    let mut scrape = false;
    let mut hit_wall = false;
    for _ in 0..125 {
        game.run(100.);
        let p = pose(&game);
        if p[1] > -305. && p[10] > 0.2 {
            scrape = true;
            assert!(p[7] > 8., "side contact should preserve momentum");
        }
        if p[1] < -365. && p[10] > 0.35 {
            hit_wall = true;
        }
        assert!(p[1] > -372., "passed through the wall {p:?}");
    }
    let stopped = pose(&game);
    assert!(scrape && hit_wall && stopped[7] < 1., "{stopped:?}");
    game.key_up("KeyW");
    game.hold("KeyS", 1500.);
    let reverse = pose(&game);
    assert!(
        reverse[7] < -2. && reverse[1] > stopped[1] + 1.,
        "{stopped:?} -> {reverse:?}"
    );
    assert_eq!(reverse[10], 0.);
}

#[test]
fn elapsed_ticks_include_idle_time_without_republishing_every_frame() {
    let mut game = game();
    let ticks = |g: &Game| g.world().published("ticks").unwrap().as_number().unwrap();
    game.run(2000.);
    assert_eq!(ticks(&game), 0.);
    game.hold("KeyW", 500.);
    assert_eq!(ticks(&game), 150.);
    assert_eq!(ticks(&game), game.world().tick() as f64);
    game.key_down("Space");
    game.run(1000.);
    let parked = ticks(&game);
    game.run(1000.);
    assert_eq!(ticks(&game), parked);
    game.key_up("Space");
    game.run(17.);
    assert_eq!(ticks(&game), game.world().tick() as f64);
}

fn broken(g: &Game) -> String {
    g.world()
        .published("broken")
        .unwrap()
        .as_str()
        .unwrap()
        .to_owned()
}

#[test]
fn clipping_a_parking_sign_records_one_hit_through_save_and_restart() {
    let mut first = game();
    assert!(broken(&first).is_empty());
    first.key_down("KeyW");
    first.run(600.);
    first.hold("KeyD", 775.);
    first.run(750.);
    let hit = broken(&first);
    let fields: Vec<&str> = hit.split(',').collect();
    assert_eq!(fields.len(), 5, "{hit}");
    assert!(fields[0].parse::<usize>().is_ok());
    assert!(fields[1].parse::<f32>().unwrap().abs() < 2.);
    assert!(fields[2].parse::<f32>().unwrap() < -8.);
    let nx = fields[3].parse::<f32>().unwrap();
    let nz = fields[4].parse::<f32>().unwrap();
    assert!((nx.hypot(nz) - 1.).abs() < 0.001);
    assert!(pose(&first)[7] > 8., "impact should leave forward momentum");

    let mut restored = game();
    restored.restore(&first.save().unwrap()).unwrap();
    for sim in [&mut first, &mut restored] {
        assert_eq!(broken(sim), hit);
        sim.run(220.);
        assert_eq!(broken(sim), hit);
    }
    assert_eq!(first.world().hash(), restored.world().hash());
    restored.bind(&[Value::Bool(true)], None).unwrap();
    assert_eq!(broken(&restored), "");
    assert_eq!(pose(&restored), pose(&game()));
    assert_eq!(
        restored.world().published("ticks").unwrap().as_number(),
        Some(0.)
    );
}

#[test]
fn sustained_left_turn_takes_down_the_lamp_at_bremner() {
    let mut g = game();
    g.key_down("KeyW");
    g.run(1600.);
    g.key_down("KeyA");
    let mut hit = None;
    for _ in 0..30 {
        g.run(100.);
        if !broken(&g).is_empty() {
            let p = pose(&g);
            assert!(
                (p[0] + 16.1).abs() < 4. && (p[1] + 288.57).abs() < 4.,
                "{p:?}"
            );
            assert!(p[10] > 0.05);
            hit = Some(broken(&g));
            break;
        }
    }
    let record = hit.expect("missed the lamp");
    let fields: Vec<_> = record.split(',').collect();
    // the lamp inherits the car's velocity after crossing the curb.
    let vx = fields[1].parse::<f32>().unwrap();
    let vz = fields[2].parse::<f32>().unwrap();
    assert!(
        (-12.5..-11.0).contains(&vx) && (4.0..5.5).contains(&vz),
        "{record}"
    );
    g.run(400.);
    assert_eq!(broken(&g), record);
}

fn parked(g: &Game) -> String {
    g.world()
        .published("parked")
        .unwrap()
        .as_str()
        .unwrap()
        .to_owned()
}

#[test]
fn moving_parked_car_survives_save_and_restart_resets_the_curb() {
    let mut first = game();
    assert!(parked(&first).is_empty());
    first.key_down("KeyW");
    first.run(3200.);
    let moving = parked(&first);
    assert!(!moving.is_empty());
    let mut restored = game();
    restored.restore(&first.save().unwrap()).unwrap();
    assert_eq!(parked(&restored), moving);
    for sim in [&mut first, &mut restored] {
        sim.run(750.);
    }
    assert_ne!(parked(&first), moving);
    assert_eq!(parked(&restored), parked(&first));
    assert_eq!(restored.world().hash(), first.world().hash());
    restored.bind(&[Value::Bool(true)], None).unwrap();
    assert!(parked(&restored).is_empty());
}

#[test]
fn controller_steering_and_gas_are_independent_and_release_without_a_restart() {
    let mut sim = game();
    let mut settings = Options {
        controller: "0.35,0.8,0,0,".into(),
        ..Options::default()
    };
    sim.bind(&settings.values(), None).unwrap();
    sim.run(900.);
    let moving = pose(&sim);
    assert!(
        moving[7] > 1. && moving[8] > 0.1 && moving[13] > 0.65,
        "{moving:?}"
    );
    settings.controller.clear();
    sim.bind(&settings.values(), None).unwrap();
    assert_eq!(pose(&sim), moving);
    sim.run(500.);
    let coasting = pose(&sim);
    assert!(
        coasting[7] > 0. && coasting[8].abs() < 0.01 && coasting[13] < 0.1,
        "{coasting:?}"
    );
    settings.controller = "NaN,0.8,0,0,".into();
    sim.bind(&settings.values(), None).unwrap();
    sim.run(100.);
    assert_eq!(pose(&sim)[13], 0.);
    sim.hold("KeyW", 500.);
    assert!(pose(&sim)[13] > 0.8);
}

#[test]
fn toronto_map_places_the_car_at_rest_once_and_restart_returns_to_bremner() {
    let mut g = game();
    let start = pose(&g);
    g.hold("KeyW", 800.);
    let mut options = Options {
        journey: "1,drive,9,-333,0.98".into(),
        ..Options::default()
    };
    g.bind(&options.values(), None).unwrap();
    g.run(34.);
    let arrival = pose(&g);
    assert_eq!(&arrival[..6], &[9., -333., 0.98, 9., -333., 0.98]);
    assert_eq!(&arrival[6..], &[0., 0., 0., 0., 0., 900., 1., 0., 0.]);
    g.hold("KeyW", 750.);
    assert!(pose(&g)[7] > 1.);
    options.restart = true;
    options.journey.clear();
    g.bind(&options.values(), None).unwrap();
    g.run(34.);
    assert_eq!(pose(&g), start);
}

fn request_journey(g: &mut Game, command: &str) {
    let options = Options {
        journey: command.into(),
        ..Options::default()
    };
    g.bind(&options.values(), None).unwrap();
    g.run(34.);
}

fn read_text(g: &Game, key: &str) -> String {
    g.world().published(key).unwrap().as_str().unwrap().into()
}

#[test]
fn toronto_departure_matches_the_flight_control_and_does_not_retrigger() {
    let mut manual = game();
    manual.tap("KeyF");
    manual.run(34.);
    let mut linked = game();
    request_journey(&mut linked, "1,bishop");
    assert!(!read_text(&linked, "flight").is_empty());
    assert_eq!(read_text(&linked, "flight"), read_text(&manual, "flight"));
    linked.tap("KeyF");
    linked.run(100.);
    assert!(read_text(&linked, "flight").is_empty());
    assert_eq!(pose(&linked), pose(&game()));

    let mut settings = Options {
        holding: true,
        journey: "2,bishop".into(),
        ..Options::default()
    };
    linked.bind(&settings.values(), None).unwrap();
    linked.run(34.);
    assert!(read_text(&linked, "flight").is_empty());
    settings.holding = false;
    settings.visit = "garage,1".into();
    linked.bind(&settings.values(), None).unwrap();
    linked.run(34.);
    assert_eq!(read_text(&linked, "room"), "garage");
    assert!(read_text(&linked, "flight").is_empty());
    settings.journey = "3,bishop".into();
    linked.bind(&settings.values(), None).unwrap();
    linked.run(34.);
    assert!(read_text(&linked, "flight").is_empty());
    assert_eq!(read_text(&linked, "room"), "garage");
}

#[test]
fn toronto_map_distinguishes_the_two_decks_from_lower_simcoe_street() {
    let mut g = game();
    request_journey(&mut g, "1,drive,21.867,-665.416,-0.46054,1");
    assert_eq!(&pose(&g)[..2], &[21.867, -665.416]);
    assert!(read_text(&g, "highway").starts_with("1,11.350,"));
    g.hold("KeyW", 500.);
    assert!(pose(&g)[1] < -665.416);
    request_journey(&mut g, "2,drive,12.053,-661.522,2.67877,2");
    assert_eq!(&pose(&g)[..2], &[12.053, -661.522]);
    assert!(read_text(&g, "highway").starts_with("2,11.350,"));
    request_journey(&mut g, "3,drive,21.867,-665.416,-1.92048");
    assert_eq!(&pose(&g)[..3], &[21.867, -665.416, -1.92048]);
    assert!(read_text(&g, "highway").is_empty());
}

#[test]
fn campus_visit_leaves_the_car_on_st_george_while_the_player_walks() {
    let mut g = game();
    request_journey(
        &mut g,
        "1,visit,-2315.57,470.032,-1.85335,-2355,300,-1.84665",
    );
    assert_eq!(
        &pose(&g)[..7],
        &[-2355., 300., -1.84665, -2315.57, 470.032, -1.85335, 1.]
    );
    g.hold("KeyW", 500.);
    assert!(pose(&g)[0] < -2355.);
    assert_eq!(&pose(&g)[3..5], &[-2315.57, 470.032]);
}

#[test]
fn unsafe_or_unsupported_toronto_journeys_leave_the_flight_and_driver_untouched() {
    let mut g = game();
    let before = pose(&g);
    g.tap("KeyF");
    g.run(34.);
    let flight = read_text(&g, "flight");
    assert!(!flight.is_empty());
    for command in [
        "1,drive,-9000,8000,0",
        "2,drive,-209,-357,0",
        "3,drive,9,-333,NaN",
        "4,drive,9,-333,0.98,1",
        "5,drive,21.867,-665.416,2.68,1",
        "6,drive,290.55,196.52,-0.29,1",
        "7,drive,9,-333,0.98,3",
        "8,walk,9,-333,0.98",
        "9,fly,2,1",
        "10,taxi,2,1",
        "11,cruise,9,-333,0,500",
        "12,bishop,0",
        "bad,bishop",
        "bad,drive,9,-333,0.98",
        // on the paved edge of bremner boulevard, overlapping a parked car.
        "13,drive,42.273,-171.011,0.12192",
        "15,visit,9,-333,0.98,9,-333,0",
        "16,visit,9,-333,0.98,-2355,300,0",
        "17,visit,9,-333,0.98,-209,-357,0",
        "18,visit,-209,-357,0,9,-333,0.98",
    ] {
        request_journey(&mut g, command);
        assert_eq!(pose(&g), before, "{command}");
        assert_eq!(read_text(&g, "flight"), flight, "{command}");
    }
    request_journey(&mut g, "14,drive,9,-333,0.98,0");
    assert!(read_text(&g, "flight").is_empty());
    assert_eq!(&pose(&g)[..3], &[9., -333., 0.98]);
}

#[test]
fn map_can_reenter_your_own_car_but_does_not_escape_an_interior_or_a_held_grid() {
    let mut g = game();
    let before = pose(&g);
    interact(&mut g);
    assert_eq!(pose(&g)[6], 1.);
    request_journey(&mut g, "1,drive,21.745,-268.604,-0.47884");
    assert_eq!(pose(&g), before);
    let mut options = Options {
        holding: true,
        journey: "2,drive,9,-333,0.98".into(),
        ..Options::default()
    };
    g.bind(&options.values(), None).unwrap();
    g.run(34.);
    options.holding = false;
    g.bind(&options.values(), None).unwrap();
    g.run(34.);
    assert_eq!(pose(&g), before);
    options.visit = "garage,1".into();
    g.bind(&options.values(), None).unwrap();
    g.run(34.);
    assert_eq!(read_text(&g, "room"), "garage");
    let garage = pose(&g);
    options.journey = "3,drive,9,-333,0.98".into();
    g.bind(&options.values(), None).unwrap();
    g.run(34.);
    assert_eq!(pose(&g), garage);
    assert_eq!(read_text(&g, "room"), "garage");
}
