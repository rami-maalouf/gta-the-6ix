use exact_game::Sim;
use toronto_drive_logic::{Options, TorontoDrive};

type Game = Sim<TorontoDrive>;

fn game() -> Game {
    Sim::new(Options::default()).unwrap()
}

fn published(game: &Game, name: &str) -> String {
    game.world()
        .published(name)
        .unwrap()
        .as_str()
        .unwrap()
        .into()
}

fn flight(game: &Game) -> [f32; 16] {
    let fields: Vec<f32> = published(game, "flight")
        .split(',')
        .map(|v| v.parse().unwrap())
        .collect();
    assert!(fields.iter().all(|v| v.is_finite()));
    assert_eq!(fields.len(), if fields[9] == 5. { 20 } else { 16 });
    fields[..16].try_into().unwrap()
}

fn tap(game: &mut Game, key: &str) {
    game.tap(key);
    game.run(34.);
}

#[test]
fn fast_forward_matches_the_same_flight_time_at_normal_speed() {
    let mut fast = game();
    let mut normal = game();
    for g in [&mut fast, &mut normal] {
        tap(g, "KeyP");
        g.hold("KeyW", 35000.);
    }
    // include the selection tick in each half-second interval.
    for (key, rate) in [
        ("Digit2", 2.),
        ("Digit3", 4.),
        ("Digit4", 8.),
        ("Digit5", 10.),
        ("Digit6", 20.),
        ("Digit1", 1.),
    ] {
        fast.tap(key);
        fast.run(500.);
        normal.run(500. * rate);
        let p = flight(&fast);
        assert_eq!(&p[14..], &[rate as f32, 20.]);
        assert_eq!(&p[..14], &flight(&normal)[..14], "{key}");
    }
}

#[test]
fn runway_rates_match_normal_physics_and_carry_into_climb() {
    for airport in ["KeyY", "KeyP"] {
        let mut fast = game();
        let mut normal = game();
        for g in [&mut fast, &mut normal] {
            tap(g, airport);
            assert_eq!(&flight(g)[14..], &[1., 4.]);
        }
        for (key, rate) in [
            ("BracketRight", 2.),
            ("BracketRight", 4.),
            ("BracketRight", 4.),
            ("Digit6", 4.),
            ("BracketLeft", 2.),
            ("Digit0", 1.),
            ("Digit3", 4.),
        ] {
            tap(&mut fast, key);
            assert_eq!(&flight(&fast)[14..], &[rate, 4.], "{airport} {key}");
        }
        fast.key_down("KeyW");
        normal.key_down("KeyW");
        let mut rolling = false;
        let mut climbing = false;
        for _ in 0..18 {
            fast.run(500.);
            normal.run(2000.);
            let p = flight(&fast);
            assert_eq!(&p[..14], &flight(&normal)[..14], "{airport} {p:?}");
            assert_eq!(p[14], 4.);
            if p[1] >= 65. {
                assert_eq!(p[15], 20.);
                break;
            }
            assert_eq!(p[15], 4.);
            rolling |= p[9] == 1. && p[6] > 0.;
            climbing |= p[9] == 2. && p[1] > 0.;
        }
        assert!(rolling && climbing && flight(&fast)[1] >= 65.);
        tap(&mut fast, "Digit6");
        assert_eq!(flight(&fast)[14], 20.);
    }
}

#[test]
fn brake_resets_runway_time_and_releases_even_when_parked() {
    let mut g = game();
    tap(&mut g, "KeyF");
    for moving in [false, true] {
        tap(&mut g, "Digit3");
        if moving {
            g.hold("KeyW", 500.);
            assert!(flight(&g)[6] > 0.);
        }
        assert_eq!(&flight(&g)[14..], &[4., 4.]);
        g.key_down("Space");
        tap(&mut g, "BracketRight");
        assert_eq!(&flight(&g)[14..], &[1., 1.]);
        g.key_up("Space");
        g.run(34.);
        assert_eq!(&flight(&g)[14..], &[1., 4.]);
    }
}

#[test]
fn rate_steps_clamp_and_only_apply_to_the_current_flight() {
    let mut g = game();
    tap(&mut g, "KeyF");
    tap(&mut g, "Digit6");
    assert_eq!(&flight(&g)[14..], &[1., 4.]);
    g.hold("KeyW", 24500.);
    assert_eq!(&flight(&g)[14..], &[1., 20.]);
    for rate in [2., 4., 8., 10., 20., 20.] {
        tap(&mut g, "BracketRight");
        assert_eq!(flight(&g)[14], rate);
    }
    for rate in [10., 8., 4., 2., 1., 1.] {
        tap(&mut g, "BracketLeft");
        assert_eq!(flight(&g)[14], rate);
    }
    for key in ["Digit0", "KeyL", "KeyX"] {
        tap(&mut g, "Digit6");
        assert_eq!(flight(&g)[14], 20.);
        tap(&mut g, key);
        assert_eq!(flight(&g)[14], 1., "{key}");
    }
    g.hold("KeyW", 24500.);
    tap(&mut g, "Digit6");
    tap(&mut g, "KeyF");
    assert_eq!(published(&g, "flight"), "");
    tap(&mut g, "KeyF");
    assert_eq!(&flight(&g)[14..], &[1., 4.]);
}

#[test]
fn fast_forward_stops_on_braking_descent_below_65m_stall_or_turnback() {
    for key in [Some("Space"), Some("ArrowDown"), Some("KeyS"), None] {
        let mut g = game();
        tap(&mut g, "KeyF");
        g.hold("KeyW", 24500.);
        tap(&mut g, "Digit6");
        assert_eq!(flight(&g)[14], 20.);
        if let Some(key) = key {
            g.key_down(key);
        }
        for _ in 0..60 {
            g.run(100.);
            if flight(&g)[14] == 1. {
                break;
            }
        }
        let p = flight(&g);
        assert_eq!(&p[14..], &[1., 1.], "{key:?} {p:?}");
        match key {
            Some("Space") => assert!(p[1] > 65. && p[9] == 2.),
            Some("ArrowDown") => assert!(p[1] < 65. && p[9] == 2.),
            Some("KeyS") => assert_eq!(p[9], 3.),
            None => assert_eq!(p[10], 1.),
            _ => unreachable!(),
        }
        tap(&mut g, "BracketRight");
        assert_eq!(flight(&g)[14], 1.);
    }
}

#[test]
fn plane_freezes_ground_and_returns_to_the_same_walker() {
    let mut g = game();
    tap(&mut g, "KeyL");
    assert_eq!(published(&g, "flight"), "");
    g.hold("ArrowUp", 650.);
    g.hold("Space", 1100.);
    tap(&mut g, "KeyE");
    let pose = published(&g, "pose");
    assert_eq!(pose.split(',').nth(6), Some("1"));
    tap(&mut g, "KeyF");
    let start = flight(&g);
    assert_eq!(&start[11..13], &[0., 0.]);
    assert_eq!(start[9], 0.);
    g.hold("KeyW", 1800.);
    assert_eq!(flight(&g)[9], 1.);
    assert_eq!(published(&g, "pose"), pose);
    tap(&mut g, "KeyX");
    assert_eq!(flight(&g), start);
    tap(&mut g, "KeyF");
    assert_eq!(published(&g, "flight"), "");
    assert_eq!(published(&g, "pose"), pose);
}

#[test]
fn switch_airports_from_the_car_and_in_flight() {
    let mut g = game();
    let car = published(&g, "pose");
    tap(&mut g, "KeyP");
    let jet = flight(&g);
    assert_eq!(&jet[11..13], &[1., 2.]);
    assert!(
        (jet[0] + 3752.7).abs() < 1. && (jet[2] - 21902.).abs() < 1.,
        "{jet:?}"
    );
    g.hold("KeyW", 2500.);
    tap(&mut g, "KeyX");
    assert_eq!(flight(&g), jet);
    tap(&mut g, "KeyY");
    let dash = flight(&g);
    assert_eq!(&dash[11..13], &[0., 0.]);
    assert!(
        (dash[0] - 1452.6).abs() < 1. && (dash[2] - 900.4).abs() < 1.,
        "{dash:?}"
    );
    g.hold("KeyW", 23000.);
    tap(&mut g, "KeyP");
    assert_eq!(flight(&g), jet);
    tap(&mut g, "KeyF");
    assert_eq!(published(&g, "flight"), "");
    assert_eq!(published(&g, "pose"), car);
    tap(&mut g, "KeyF");
    assert_eq!(flight(&g), dash);
}

#[test]
fn both_departures_clear_obstacles_and_bank_back_at_the_boundary() {
    for (key, hold, cruise, altitude) in
        [("KeyY", 20000., 112., 420.), ("KeyP", 27500., 141., 610.)]
    {
        let mut g = game();
        tap(&mut g, key);
        g.hold("KeyW", hold);
        let airborne = flight(&g);
        assert_eq!(airborne[9], 2., "{airborne:?}");
        assert!(airborne[1] > 4. && airborne[8] > 4., "{airborne:?}");
        let mut turned = false;
        let mut inbound = false;
        for second in 0..175 {
            g.run(1000.);
            let p = flight(&g);
            assert_eq!(p[9], 2., "{key} {second} {p:?}");
            assert!(
                (-14400.0..8600.0).contains(&p[0]) && (-8800.0..25700.0).contains(&p[2]),
                "{p:?}"
            );
            if second == 83 {
                assert!(
                    (altitude - p[1]).abs() < 2. && (cruise - p[6]).abs() < 7.,
                    "{p:?}"
                );
            }
            turned |= p[10] == 1.;
            inbound |= turned && p[10] == 0.;
        }
        assert!(inbound, "{key} {:?}", flight(&g));
    }
}

#[test]
fn assisted_approach_lands_stops_and_can_depart_again_at_both_airports() {
    for (key, speed, stop_time, takeoff_time) in
        [("KeyY", 60., 41000., 20000.), ("KeyP", 69., 46000., 27500.)]
    {
        let mut g = game();
        tap(&mut g, key);
        let start = flight(&g);
        tap(&mut g, "KeyL");
        let initial = flight(&g);
        assert!(
            initial[1] > 70. && initial[9] == 2. && (initial[6] - speed).abs() < 1.,
            "{initial:?}"
        );
        g.hold("Space", stop_time);
        let end = flight(&g);
        assert_eq!(end[9], 4., "{end:?}");
        assert!(end[1] == 0. && end[6] == 0. && end[7] == 0. && end[8] == 0.);
        assert_eq!(&end[11..13], &start[11..13]);
        tap(&mut g, "Digit3");
        assert_eq!(&flight(&g)[14..], &[4., 4.]);
        g.hold("KeyW", takeoff_time / 4.);
        assert_eq!(flight(&g)[9], 2., "{:?} after {end:?}", flight(&g));
    }
}

#[test]
fn power_can_change_while_the_pilot_pitches_up_or_down() {
    let mut g = game();
    tap(&mut g, "KeyF");
    tap(&mut g, "KeyL");
    g.key_down("ArrowUp");
    g.hold("KeyW", 1050.);
    g.key_up("ArrowUp");
    let climb = flight(&g);
    assert!(climb[4] > 0.2 && climb[7] > 0.75, "{climb:?}");
    g.key_down("ArrowDown");
    g.hold("KeyS", 1050.);
    g.key_up("ArrowDown");
    let descent = flight(&g);
    assert!(descent[4] < -0.2 && descent[7] < 0.35, "{descent:?}");
}

#[test]
fn pitch_and_bank_can_be_combined_without_changing_engine_power() {
    let mut g = game();
    tap(&mut g, "KeyF");
    tap(&mut g, "KeyL");
    g.key_down("ArrowUp");
    g.hold("ArrowRight", 1400.);
    g.key_up("ArrowUp");
    let rising = flight(&g);
    assert!(
        rising[4] > 0.2 && rising[5] > 0.47 && rising[3] > -0.25 && rising[7] == 0.29,
        "{rising:?}"
    );
    g.run(2100.);
    let level = flight(&g);
    assert!(level[4].abs() < 0.02 && level[5].abs() < 0.02);
    g.hold("ArrowDown", 700.);
    let falling = flight(&g);
    assert!(falling[4] < -0.2 && falling[7] == 0.29, "{falling:?}");
}

#[test]
fn crash_skids_rebounds_and_restores_mid_impact() {
    for airport in ["KeyY", "KeyP"] {
        let mut g = game();
        tap(&mut g, airport);
        let spawn = flight(&g);
        tap(&mut g, "KeyL");
        g.key_down("ArrowDown");
        for _ in 0..400 {
            g.run(34.);
            if flight(&g)[9] == 5. {
                break;
            }
        }
        g.key_up("ArrowDown");
        let start = flight(&g);
        assert_eq!(start[9], 5., "{start:?}");
        let expected: Vec<f32> = published(&g, "flight")
            .split(',')
            .skip(16)
            .map(|v| v.parse().unwrap())
            .collect();
        assert_eq!(expected[2], if airport == "KeyY" { 1. } else { 0. });
        assert!(expected[3] > 15.);
        assert_eq!(start[13], 0.); // The gear folded under load.
        assert!(start[6] > 10. && start[7] == 0.);
        assert_eq!(&start[14..], &[1., 1.]);
        let mut restored = game();
        restored.restore(&g.save().unwrap()).unwrap();
        for sim in [&mut g, &mut restored] {
            sim.hold("KeyW", 250.);
            let skid = flight(sim);
            assert_eq!(skid[9], 5.);
            assert!(skid[6] < start[6] && skid[7] == 0.);
            assert!(skid[4] > start[4]);
            assert!(skid[1] < start[1]);
            sim.run(35000.);
            let end = flight(sim);
            assert!((end[1] + if airport == "KeyY" { 0.69 } else { 1.42 }).abs() < 0.01);
            assert!((end[0] - start[0] - expected[0]).abs() < 0.01);
            assert!((end[2] - start[2] - expected[1]).abs() < 0.01);
            assert_eq!([end[6], end[8]], [0.; 2]);
            sim.run(500.);
            assert_eq!(flight(sim), end);
        }
        assert_eq!(g.world().hash(), restored.world().hash());
        tap(&mut g, "KeyX");
        assert_eq!(flight(&g), spawn);
    }
}

#[test]
fn diving_into_the_lake_crashes_and_x_resets_the_plane() {
    let mut g = game();
    tap(&mut g, "KeyF");
    let spawn = flight(&g);
    tap(&mut g, "KeyL");
    g.hold("ArrowDown", 30000.);
    let hit = flight(&g);
    assert_eq!(hit[9], 5., "{hit:?}");
    assert_eq!(hit[6], 0.);
    g.hold("KeyW", 900.);
    assert_eq!(flight(&g), hit);
    tap(&mut g, "KeyX");
    assert_eq!(flight(&g), spawn);
}

#[test]
fn flight_control_and_turn_inertia_survive_restore() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 29500.);
    g.key_down("KeyA");
    g.run(520.);
    let mut restored = game();
    restored.restore(&g.save().unwrap()).unwrap();
    for sim in [&mut g, &mut restored] {
        sim.run(600.);
        sim.key_up("KeyA");
        sim.run(300.);
    }
    assert_eq!(flight(&g), flight(&restored));
    assert_eq!(g.world().hash(), restored.world().hash());
}

#[test]
fn holding_up_levels_at_the_ceiling() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 21000.);
    g.hold("ArrowUp", 89500.);
    let p = flight(&g);
    assert!(
        p[1] > 1599. && p[1] <= 1600. && p[8].abs() < 0.1 && p[9] == 2.,
        "{p:?}"
    );
}

#[test]
fn a_stalled_plane_drops_its_nose_and_recovers_under_power() {
    let mut g = game();
    tap(&mut g, "KeyF");
    g.hold("KeyW", 24500.);
    g.key_down("KeyS");
    for _ in 0..470 {
        g.run(100.);
        if flight(&g)[9] == 3. {
            break;
        }
    }
    g.run(300.);
    g.key_up("KeyS");
    let stall = flight(&g);
    assert!(
        stall[9] == 3. && stall[4] < -0.1 && stall[8] < -3.,
        "{stall:?}"
    );
    g.hold("KeyW", 4200.);
    let recovered = flight(&g);
    assert!(
        recovered[9] == 2. && recovered[6] > 48. && recovered[8].abs() < 0.5,
        "{recovered:?}"
    );
}

#[test]
fn lever_retains_power_while_pitch_and_roll_change_and_gear_locks_near_ground() {
    use exact_game::Args;

    let mut sim = game();
    tap(&mut sim, "KeyF");
    tap(&mut sim, "KeyG");
    assert_eq!(flight(&sim)[13], 1.);
    let mut settings = Options {
        controller: "0,0,0,0,0.97".into(),
        ..Options::default()
    };
    sim.bind(&settings.values(), None).unwrap();
    sim.run(24000.);
    assert!(flight(&sim)[1] > 65.);
    assert_eq!(flight(&sim)[13], 0.);
    tap(&mut sim, "KeyG");
    assert_eq!(flight(&sim)[13], 1.);
    settings.controller = "0.5,0,-0.35,0,".into();
    sim.bind(&settings.values(), None).unwrap();
    sim.run(1200.);
    let p = flight(&sim);
    assert!(p[4] < 0. && p[5] > 0.2 && p[7] == 0.97, "{p:?}");
    settings.controller.clear();
    sim.bind(&settings.values(), None).unwrap();
    tap(&mut sim, "KeyL");
    sim.hold("Space", 41000.);
    assert_eq!(flight(&sim)[9], 4.);
    assert_eq!(flight(&sim)[13], 1.);
}
