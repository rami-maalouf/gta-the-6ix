use exact_game::*;
mod airports;
mod airspace;
mod controller;
mod district;
mod flight;
mod location;
mod nearby;
mod physics;
mod route;
use physics::Driver;
use route::ROAD;

#[derive(Default, Args)]
pub struct Options {
    #[restart]
    pub restart: bool,
    pub grid: String,
    #[live]
    pub holding: bool,
    #[live]
    pub paused: bool,
    #[live]
    pub weather: String,
    #[live]
    pub controller: String,
    #[live]
    pub visit: String,
    #[live]
    pub journey: String,
    #[live]
    pub vehicle: String,
    #[live]
    pub traffic: String,
    #[live]
    pub nearby: String,
}

fn publish_position(w: &mut World, ticks: u64) {
    let d = w.resource::<Driver>();
    let p = d.position;
    let height = if d.walking { 1.68 } else { 1.55 };
    let eye = Vec3::new(p.x, height, p.y);
    let direction = d.forward();
    let speed = d.signed_speed();
    let pose = format!(
        "{:.3},{:.3},{:.5},{:.3},{:.3},{:.5},{},{:.3},{:.3},{:.3},{:.3},{:.0},{},{:.3},{:.3}",
        p.x,
        p.y,
        d.heading,
        d.car.x,
        d.car.y,
        d.car_heading,
        u8::from(d.walking),
        speed,
        d.steering,
        d.slip,
        d.impact,
        d.rpm,
        d.gear,
        d.throttle,
        d.brake,
    );
    w.publish("damage", d.damage() as f64);
    w.publish("highway", d.highway_pose());
    w.publish("room", d.visit.room.as_str());
    w.publish("parked", d.parked_pose());
    w.publish("broken", d.broken.as_str());
    if w.published("pose")
        .is_some_and(|old| old.as_str() == Some(pose.as_str()))
    {
        return;
    }
    w.publish("ticks", ticks as f64);
    *w.require_mut::<Transform>("camera") = Transform::at(eye.x, eye.y, eye.z)
        .looking_at(eye + Vec3::new(direction.x, 0., direction.y), Vec3::Y);
    w.publish("pose", pose);
    w.publish("speed", (speed.abs() * 3.6).round() as u32);
}

fn block(w: &mut World, at: [f32; 3], size: [f32; 3], color: &str) {
    w.spawn((
        Transform::at(at[0], at[1], at[2]),
        Mesh::cuboid(Vec3::from_array(size)),
        Material::hex(color),
    ));
}

fn cylinder(w: &mut World, at: [f32; 3], radius: f32, height: f32, color: &str) {
    w.spawn((
        Transform::at(at[0], at[1], at[2]),
        Mesh::cylinder(radius, height),
        Material::hex(color),
    ));
}

fn spawn_scenery(w: &mut World) {
    w.insert_resource(Environment {
        background: Some(Color::hex("#abcde0")),
        ..Default::default()
    });
    block(w, [0., -1., -250.], [1500., 1.8, 1500.], "#97aa97");
    for segment in ROAD.windows(2) {
        let [x, z] = segment[0];
        let [end_x, end_z] = segment[1];
        let delta = Vec3::new(end_x - x, 0., end_z - z);
        let mid = Vec3::new((x + end_x) * 0.5, 0., (z + end_z) * 0.5);
        for (width, y, color) in [
            (25., 0., "#c9c4b9"),
            (18., 0.12, "#50575d"),
            (0.17, 0.24, "#edd596"),
        ] {
            let pose =
                Transform::at(mid.x, y, mid.z).looking_at(mid + delta + Vec3::Y * y, Vec3::Y);
            w.spawn((
                pose,
                Mesh::cuboid(Vec3::new(width, 0.09, delta.length() + 0.25)),
                Material::hex(color),
            ));
        }
    }
    // landmark silhouettes around the approach, in approximate positions
    cylinder(w, [-207., 170., -359.], 6., 340., "#cdcdc5");
    cylinder(w, [-207., 345., -359.], 19., 12., "#526879");
    cylinder(w, [-207., 353., -359.], 16., 4., "#dadad1");
    cylinder(w, [-207., 397., -359.], 3., 84., "#bfc6c6");
    cylinder(w, [-207., 491., -359.], 1.4, 104., "#ce7770");
    let mut roof = Transform::at(-81.5, 12., -175.);
    roof.scale = Vec3::new(68., 31., 77.);
    w.spawn((roof, Mesh::sphere(1.), Material::hex("#e8e8df")));
    for i in 0..8 {
        let z = 15. - i as f32 * 38.;
        let height = 19. + ((i * 17) % 41) as f32;
        block(w, [35., height * 0.5, z], [28., height, 30.], "#748c99");
        for floor in 1..(height as i32 / 4) {
            block(w, [20.9, floor as f32 * 4., z], [0.3, 1.3, 28.], "#adc3c9");
        }
    }
    w.spawn_named(
        "sun",
        (
            Transform::at(40., 75., 20.).looking_at(Vec3::ZERO, Vec3::Y),
            DirectionalLight::default(),
        ),
    );
}

pub struct TorontoDrive;
impl Game for TorontoDrive {
    const ID: &'static str = "toronto-drive";
    const HZ: u32 = 60;
    type Args = Options;

    fn actions() -> Actions {
        Actions::new()
            .stick("drive", controller::stick(Stick::wasd().or_arrows()))
            .stick(
                "yoke",
                controller::stick(Stick::wasd().or_keys("KeyW", "KeyS", "ArrowLeft", "ArrowRight")),
            )
            .button("brake", &["Space"])
            .button("interact", &["KeyE"])
            .button("plane", &["KeyF"])
            .button("bishop", &["KeyY"])
            .button("pearson", &["KeyP"])
            .button("relaunch", &["KeyX"])
            .button("approach", &["KeyL"])
            .button("gear", &["KeyG"])
            .button("slower", &["BracketLeft"])
            .button("faster", &["BracketRight"])
            .button("rate1", &["Digit0", "Digit1", "Numpad0", "Numpad1"])
            .button("rate2", &["Digit2", "Numpad2"])
            .button("rate4", &["Digit3", "Numpad3"])
            .button("rate8", &["Digit4", "Numpad4"])
            .button("rate10", &["Digit5", "Numpad5"])
            .button("rate20", &["Digit6", "Numpad6"])
            .button("climb", &["ArrowUp"])
            .button("descend", &["ArrowDown"])
    }

    fn setup(w: &mut World, options: &Options) {
        w.insert_resource(Driver::at_grid(&options.grid));
        w.insert_resource(flight::Flight::default());
        w.insert_resource(flight::Journey::default());
        w.publish("flight", "");
        if !cfg!(target_arch = "wasm32") {
            spawn_scenery(w);
        }
        w.spawn_named(
            "camera",
            (
                Transform::at(0., 1.65, 0.),
                Camera {
                    far: 1200.,
                    ..Camera::default()
                },
            ),
        );
        publish_position(w, 0);
    }

    fn paused(options: &Options) -> bool {
        options.paused
    }

    fn tick(w: &mut World, input: &Input, options: &Options) {
        if flight::travel(w, options) {
            publish_position(w, w.tick_end().tick);
            return;
        }
        if options.holding {
            if w.resource::<Driver>().signed_speed() != 0. {
                w.resource_mut::<Driver>().stop();
                publish_position(w, w.tick_end().tick);
            }
            return;
        }
        let controls = controller::Controls::read(&options.controller);
        if location::FLIGHT && flight::tick(w, input, &controls) {
            return;
        }
        let dt = w.dt();
        let changed = {
            let mut driver = w.resource_mut::<Driver>();
            let interact = input.pressed("interact");
            // Driving impacts use the traffic event. Read nearby bodies for
            // walking and the exit tick, before choosing a door.
            if (driver.walking || interact) && driver.highway == 0 && driver.visit.room.is_empty() {
                driver.nearby = nearby::parse(&options.nearby);
            } else {
                driver.nearby.clear();
            }
            let configured = driver.configure(&options.vehicle);
            let before = driver.impact;
            let contact = driver.traffic_contact(&options.traffic);
            let moved = driver.highway == 0 && driver.enter(&options.visit);
            let weather = if driver.visit.room.is_empty() {
                &options.weather
            } else {
                "clear"
            };
            driver.set_weather(weather);
            let advanced = moved
                || driver.step(
                    controls.axes(input.stick("drive")),
                    controls.brake || input.held("brake"),
                    interact,
                    dt,
                );
            driver.register_damage(before);
            advanced || contact || configured
        };
        if changed {
            publish_position(w, w.tick_end().tick);
        }
    }
}
