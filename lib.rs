use jni::objects::{JClass, JString};
use jni::sys::jstring;
use jni::JNIEnv;

#[no_mangle]
pub extern "system" fn Java_com_vpnandroid_NativeCore_parseVless(
    mut env: JNIEnv,
    _class: JClass,
    input: JString,
) -> jstring {
    let value: String = match env.get_string(&input) {
        Ok(s) => s.into(),
        Err(_) => "Не удалось прочитать строку".to_string(),
    };

    let result = if value.trim().starts_with("vless://") {
        "Ссылка VLESS распознана. Для подключения ещё требуется интеграция Xray/libXray.".to_string()
    } else {
        "Ожидается ссылка, начинающаяся с vless://".to_string()
    };

    env.new_string(result).expect("JNI string").into_raw()
}
