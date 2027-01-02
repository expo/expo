use expo_modules::expo_module;

expo_module! {
    math {
        fn add(a: f64, b: f64) -> f64 {
            a + b
        }

        fn sum(bytes: &[u8]) -> f64 {
            bytes.iter().map(|&v| v as u64).sum::<u64>() as f64
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use expo_modules::Argument;

    #[test]
    fn generated_bindings() {
        let table = math();
        assert_eq!(table.count, 2);
        let functions = unsafe { std::slice::from_raw_parts(table.functions, table.count) };
        let mut out = 0.0;
        let numbers = [Argument::number(2.0), Argument::number(3.0)];
        assert!(unsafe { (functions[0].call)(numbers.as_ptr(), &mut out) });
        assert_eq!(out, 5.0);
        for bytes in [&[][..], &[0, 255, 3]] {
            let input = Argument {
                data: bytes.as_ptr(),
                len: bytes.len(),
                number: 0.0,
            };
            assert!(unsafe { (functions[1].call)(&input, &mut out) });
            assert_eq!(out, sum(bytes));
        }
    }
}
