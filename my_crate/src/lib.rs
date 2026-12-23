//! `my_crate` — a small, dependency-free utility library.
//!
//! ```
//! use my_crate::{clamp, slugify, Stats};
//!
//! assert_eq!(clamp(15, 0, 10), 10);
//! assert_eq!(slugify("Hello, World!"), "hello-world");
//!
//! let s = Stats::from_slice(&[1.0, 2.0, 3.0]).unwrap();
//! assert_eq!(s.mean, 2.0);
//! ```

/// Clamp `value` into the inclusive range `[min, max]`.
///
/// # Panics
/// Panics if `min > max`.
pub fn clamp<T: PartialOrd>(value: T, min: T, max: T) -> T {
    assert!(min <= max, "clamp: min must be <= max");
    if value < min {
        min
    } else if value > max {
        max
    } else {
        value
    }
}

/// Turn arbitrary text into a lowercase, hyphen-separated slug.
///
/// Runs of non-alphanumeric characters collapse into a single `-`,
/// and leading/trailing separators are removed.
pub fn slugify(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut pending_sep = false;
    for c in text.chars() {
        if c.is_alphanumeric() {
            if pending_sep && !out.is_empty() {
                out.push('-');
            }
            pending_sep = false;
            out.extend(c.to_lowercase());
        } else {
            pending_sep = true;
        }
    }
    out
}

/// Summary statistics for a non-empty set of numbers.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Stats {
    pub min: f64,
    pub max: f64,
    pub mean: f64,
    /// Population variance.
    pub variance: f64,
}

impl Stats {
    /// Compute statistics. Returns `None` for an empty slice.
    pub fn from_slice(values: &[f64]) -> Option<Stats> {
        if values.is_empty() {
            return None;
        }
        let n = values.len() as f64;
        let (mut min, mut max, mut sum) = (f64::INFINITY, f64::NEG_INFINITY, 0.0);
        for &v in values {
            min = min.min(v);
            max = max.max(v);
            sum += v;
        }
        let mean = sum / n;
        let variance = values.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / n;
        Some(Stats { min, max, mean, variance })
    }

    /// Population standard deviation.
    pub fn std_dev(&self) -> f64 {
        self.variance.sqrt()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamp_works() {
        assert_eq!(clamp(-1, 0, 10), 0);
        assert_eq!(clamp(5, 0, 10), 5);
        assert_eq!(clamp(99, 0, 10), 10);
    }

    #[test]
    #[should_panic]
    fn clamp_panics_on_bad_range() {
        clamp(1, 10, 0);
    }

    #[test]
    fn slugify_works() {
        assert_eq!(slugify("  Hello,   World! "), "hello-world");
        assert_eq!(slugify("Rust 2021 Edition"), "rust-2021-edition");
        assert_eq!(slugify("!!!"), "");
    }

    #[test]
    fn stats_work() {
        let s = Stats::from_slice(&[2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0]).unwrap();
        assert_eq!(s.min, 2.0);
        assert_eq!(s.max, 9.0);
        assert_eq!(s.mean, 5.0);
        assert!((s.std_dev() - 2.0).abs() < 1e-12);
        assert!(Stats::from_slice(&[]).is_none());
    }
}
