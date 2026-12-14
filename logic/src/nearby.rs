// Street traffic is simulated by the web host. Its live snapshot replaces the
// previous one, independently of the one-shot impact events used when driving.
use super::district::BOUNDS;
use exact_game::Vec2;

pub(crate) fn parse(snapshot: &str) -> Vec<(Vec2, f32, f32)> {
    if snapshot.is_empty() {
        return Vec::new();
    }
    snapshot
        .split(';')
        .take(32) // streetCapacity in deck/traffic.js
        .filter_map(|record| {
            let mut fields = record.split(',');
            let x: f32 = fields.next()?.parse().ok()?;
            let z: f32 = fields.next()?.parse().ok()?;
            let heading: f32 = fields.next()?.parse().ok()?;
            let half_length: f32 = fields.next()?.parse().ok()?;
            // Keep cars that straddle the district boundary.
            (fields.next().is_none()
                && (BOUNDS[0] - 3. ..=BOUNDS[2] + 3.).contains(&x)
                && (BOUNDS[1] - 3. ..=BOUNDS[3] + 3.).contains(&z)
                && heading.abs() <= 3.142
                && (half_length == 1.99 || half_length == 2.18))
                .then_some((Vec2::new(x, z), heading, half_length))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn street_snapshot_is_bounded_and_skips_bad_records() {
        assert!(parse("").is_empty());
        let cars = parse("1,2,0,2.18;NaN,0,0,2.18;1,2,9,1.99;3,4,3.14159,1.99;0,0,0,99;1,2");
        assert_eq!(
            cars,
            vec![
                (Vec2::new(1., 2.), 0., 2.18),
                (Vec2::new(3., 4.), 3.14159, 1.99)
            ]
        );
        assert_eq!(parse(&"0,0,0,1.99;".repeat(50)).len(), 32);
    }
}
