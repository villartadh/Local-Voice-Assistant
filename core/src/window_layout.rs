//! Pure physical-pixel geometry for work-area fitting. No OS or user data.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Bounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

fn coordinate(n: i64) -> i32 {
    n.clamp(i32::MIN as i64, i32::MAX as i64) as i32
}

fn physical(logical: u32, scale: f64) -> u32 {
    let scale = if scale.is_finite() && scale > 0.0 { scale } else { 1.0 };
    (f64::from(logical) * scale).round().clamp(1.0, f64::from(u32::MAX)) as u32
}

/// Fit the undecorated orb into the available work area, not the full monitor.
/// Scale logical design size exactly once, including the edge margin.
pub fn orb_bounds(work: Bounds, scale: f64) -> Option<Bounds> {
    if work.width == 0 || work.height == 0 { return None; }
    let desired = physical(16, scale);
    // Preserve at least one pixel even in an unusually small work area.
    let mx = desired.min((work.width - 1) / 2);
    let my = desired.min((work.height - 1) / 2);
    let width = physical(400, scale).min(work.width - 2 * mx);
    let height = physical(580, scale).min(work.height - 2 * my);
    Some(Bounds {
        x: coordinate(i64::from(work.x) + i64::from(work.width - width - mx)),
        y: coordinate(i64::from(work.y) + i64::from(work.height - height - my)),
        width, height,
    })
}

/// Keep a Settings window's position and dimensions when already on screen.
/// If a monitor changes, shrink only as needed, then clamp its outer bounds.
pub fn fit_bounds(work: Bounds, requested: Bounds) -> Option<Bounds> {
    if work.width == 0 || work.height == 0 || requested.width == 0 || requested.height == 0 { return None; }
    let width = requested.width.min(work.width);
    let height = requested.height.min(work.height);
    let x = i64::from(requested.x).clamp(i64::from(work.x), i64::from(work.x) + i64::from(work.width - width));
    let y = i64::from(requested.y).clamp(i64::from(work.y), i64::from(work.y) + i64::from(work.height - height));
    Some(Bounds { x: coordinate(x), y: coordinate(y), width, height })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn area(x: i32, y: i32, width: u32, height: u32) -> Bounds { Bounds { x, y, width, height } }
    fn within(b: Bounds, w: Bounds) {
        assert!(b.x >= w.x && b.y >= w.y);
        assert!(i64::from(b.x) + i64::from(b.width) <= i64::from(w.x) + i64::from(w.width));
        assert!(i64::from(b.y) + i64::from(b.height) <= i64::from(w.y) + i64::from(w.height));
        assert!(b.width > 0 && b.height > 0);
    }
    #[test]
    fn orb_scales_once_at_100_125_150_percent() {
        let w = area(0, 0, 1920, 1040);
        for (scale, size, margin) in [(1.0,(400,580),16), (1.25,(500,725),20), (1.5,(600,870),24)] {
            let b = orb_bounds(w, scale).unwrap();
            assert_eq!((b.width,b.height),size);
            assert_eq!((b.x + b.width as i32, b.y + b.height as i32),(1920-margin,1040-margin));
            within(b,w);
        }
    }
    #[test]
    fn compact_720p_high_dpi_and_negative_monitor_origins_fit() {
        for w in [area(-1280, -100, 1280, 680),area(20, 64, 1280, 656),area(1980, -850, 900, 600)] {
            let b = orb_bounds(w,1.5).unwrap();
            within(b,w);
            assert_eq!(b.height, w.height - 48);
            assert_eq!(b.width,600);
        }
    }
    #[test]
    fn invalid_scale_has_safe_default_and_empty_work_area_is_ignored() {
        let w=area(0,0,800,600);
        for factor in [0.0,-1.0,f64::NAN,f64::INFINITY] {
            assert_eq!(orb_bounds(w,factor),orb_bounds(w,1.0));
        }
        assert_eq!(orb_bounds(area(0,0,0,10),1.0),None);
        let tiny=area(-5,9,1,3);
        within(orb_bounds(tiny,1.5).unwrap(),tiny);
    }
    #[test]
    fn settings_fit_preserves_visible_bounds_and_clamps_offscreen() {
        let w = area(-1280, 40, 1280, 680);
        let normal = area(-1000, 60, 800, 600);
        assert_eq!(fit_bounds(w,normal),Some(normal));
        let oversized=area(2000,-1000,1400,900);
        assert_eq!(fit_bounds(w,oversized),Some(w));
        let partial=area(-300,600,500,400);
        assert_eq!(fit_bounds(w,partial),Some(area(-500,320,500,400)));
        assert_eq!(fit_bounds(w,area(0,0,0,1)),None);
    }
}
