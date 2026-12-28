#[test]
fn hover_keeps_elements_in_place() {
    let css = include_str!("../ui/style.css");
    for rule in css.split('}') {
        let Some((selector, declarations)) = rule.rsplit_once('{') else {
            continue;
        };
        if !selector.contains(":hover") {
            continue;
        }
        for declaration in declarations.split(';') {
            let Some((property, _)) = declaration.split_once(':') else {
                continue;
            };
            assert!(
                !matches!(
                    property.trim().split('-').next().unwrap(),
                    "transform" | "translate" | "rotate" | "scale" | "padding" | "margin"
                ),
                "Смещение при наведении в правиле {rule}"
            );
        }
    }
}
