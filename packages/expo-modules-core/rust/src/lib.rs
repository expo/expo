//! Synchronous Expo module bindings. The C ABI mirrors ExpoModulesCore/RustModule.h.
//! Descriptors are immutable and contain no JS runtime references.

use std::ffi::c_char;

#[repr(C)]
pub struct Module {
    pub functions: *const Function,
    pub count: usize,
}

#[repr(C)]
pub struct Function {
    pub name: *const c_char,
    pub kinds: *const u8,
    pub arity: usize,
    pub call: unsafe extern "C" fn(*const Argument, *mut f64) -> bool,
}

#[repr(C)]
pub struct Argument {
    pub data: *const u8,
    pub len: usize,
    pub number: f64,
}

impl Argument {
    pub fn number(number: f64) -> Self {
        Self {
            number,
            len: 0,
            data: std::ptr::null(),
        }
    }
}

mod private {
    pub trait Sealed {}
    impl Sealed for f64 {}
    impl Sealed for bool {}
    impl Sealed for &[u8] {}
}

#[doc(hidden)]
pub trait Decode<'a>: private::Sealed {
    const KIND: u8;

    /// # Safety
    /// The caller must supply the matching kind. Nonempty buffers must be readable
    /// and immutable throughout 'a and fit within a single allocation.
    unsafe fn decode(arg: &'a Argument) -> Self;
}

impl Decode<'_> for f64 {
    const KIND: u8 = 0;
    unsafe fn decode(arg: &Argument) -> Self {
        arg.number
    }
}

impl Decode<'_> for bool {
    const KIND: u8 = 1;
    unsafe fn decode(arg: &Argument) -> Self {
        arg.number != 0.0
    }
}

impl<'a> Decode<'a> for &'a [u8] {
    const KIND: u8 = 2;
    unsafe fn decode(arg: &'a Argument) -> Self {
        if arg.len == 0 {
            return &[];
        }
        // SAFETY: the synchronous caller holds the buffer for this call.
        unsafe { std::slice::from_raw_parts(arg.data, arg.len) }
    }
}

/// Export a table of synchronous functions under a unique C symbol.
/// Arguments are f64, bool or borrowed byte slices. Results are f64.
/// Use the default unwinding panic strategy to translate panics into JS errors.
///
/// ```compile_fail
/// expo_modules::expo_module! {
///     invalid {
///         fn keep(bytes: &'static [u8]) -> f64 { bytes.len() as f64 }
///     }
/// }
/// ```
#[macro_export]
macro_rules! expo_module {
    ($module:ident { $(fn $name:ident($($arg:ident: $ty:ty),* $(,)?) -> f64 $body:block)+ }) => {
        $(fn $name($($arg: $ty),*) -> f64 $body)+

        #[unsafe(export_name = concat!("expo_rust_", stringify!($module)))]
        pub extern "C" fn $module() -> $crate::Module {
            const FUNCTIONS: &[$crate::Function] = &[$({
                const KINDS: &[u8] = &[$(<$ty as $crate::Decode>::KIND),*];
                const _: () = assert!(KINDS.len() <= 8, "Expo functions take up to eight arguments");

                // SAFETY: the JSI adapter validates arity and types before entry.
                // It passes a live array (also for zero arguments) and one writable result.
                unsafe extern "C" fn invoke(input: *const $crate::Argument, output: *mut f64) -> bool {
                    // Bound decoded borrows to a fresh lifetime, even if an author
                    // accidentally asks the macro for a static slice.
                    unsafe fn apply(args: &[$crate::Argument]) -> f64 {
                        let mut iter = args.iter();
                        $(let $arg = unsafe { <$ty as $crate::Decode>::decode(iter.next().unwrap()) };)*
                        self::$name($($arg),*)
                    }
                    let args = unsafe { std::slice::from_raw_parts(input, KINDS.len()) };
                    match std::panic::catch_unwind(|| unsafe { apply(args) }) {
                        Ok(value) => {
                            unsafe { output.write(value) };
                            true
                        }
                        Err(payload) => {
                            // Even a user-defined panic payload can panic on drop.
                            if let Err(secondary) = std::panic::catch_unwind(
                                std::panic::AssertUnwindSafe(|| drop(payload))
                            ) {
                                std::mem::forget(secondary);
                            }
                            false
                        }
                    }
                }
                $crate::Function {
                    name: concat!(stringify!($name), "\0").as_ptr().cast(),
                    kinds: KINDS.as_ptr(),
                    arity: KINDS.len(),
                    call: invoke,
                }
            }),+];
            $crate::Module { functions: FUNCTIONS.as_ptr(), count: FUNCTIONS.len() }
        }
    };
}

#[cfg(test)]
mod tests {
    use super::*;

    expo_module! {
        test_api {
            fn checked(flag: bool, value: f64) -> f64 {
                assert!(flag);
                value
            }
        }
    }

    #[test]
    fn catches_panics_and_preserves_the_result_slot() {
        let method = unsafe { &*test_api().functions };
        assert_eq!(
            unsafe { std::slice::from_raw_parts(method.kinds, method.arity) },
            [1, 0]
        );
        let mut out = 7.0;
        let args = [Argument::number(0.0), Argument::number(4.0)];
        assert!(!unsafe { (method.call)(args.as_ptr(), &mut out) });
        assert_eq!(out, 7.0);
    }
}
