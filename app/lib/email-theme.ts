import DOMPurify from "dompurify";

const darkMode = /prefers-color-scheme\s*:\s*dark\b|\blight-dark\(/i;
const themeProperties = new Set([
	"color", "color-scheme", "background-color", "-webkit-text-fill-color",
	"border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
	"display", "visibility", "opacity", "overflow-x", "overflow-y", "max-height",
]);

// Parse in a detached sheet. Only replay colors and visibility, without
// imports, fonts, external backgrounds or positioning rules.
function themeRules(rules: CSSRuleList): string {
	return Array.from(rules, (rule) => {
		if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) {
			const group = rule instanceof CSSMediaRule ? "media" : "supports";
			const nested = themeRules(rule.cssRules);
			return nested ? `@${group} ${rule.conditionText} { ${nested} }` : "";
		}
		if (!(rule instanceof CSSStyleRule)) return "";

		const { style } = rule;
		// CSSOM leaves the longhands empty for a shorthand such as background: var(--bg).
		const background = style.background;
		const priority = style.getPropertyPriority("background");
		for (const name of Array.from(style)) {
			if (themeProperties.has(name)) continue;
			if (name.startsWith("--") && CSS.supports("color", style.getPropertyValue(name))) continue;
			style.removeProperty(name);
		}
		if (background && !style.backgroundColor && CSS.supports("color", background)) {
			style.setProperty("background-color", background, priority);
		}
		return style.length ? `${rule.selectorText} { ${style.cssText} }` : "";
	}).filter(Boolean).join("\n");
}

export function getThemedEmail(body: string) {
	if (!darkMode.test(body) || !CSSStyleSheet.prototype.replaceSync) return null;

	// Preserve html/body classes used in selectors, including styles in the head.
	const root = DOMPurify.sanitize(body, {
		USE_PROFILES: { html: true },
		ADD_ATTR: ["target"],
		WHOLE_DOCUMENT: true,
		RETURN_DOM: true,
	});
	const header = root?.querySelector("head");
	const content = root?.querySelector("body");
	if (!root || !header || !content) return null;

	// Keep the base palette too: a night logo is often hidden by default.
	const styles = [...root.querySelectorAll("style")];
	for (const style of styles) {
		style.remove();
		const sheet = new CSSStyleSheet();
		sheet.replaceSync(style.textContent);
		// Style text is raw HTML when serialized into srcdoc.
		style.textContent = themeRules(sheet.cssRules).replaceAll("</", "<\\/");
	}
	const hasTheme = styles.some(style =>
		style.textContent && (darkMode.test(style.media) || darkMode.test(style.textContent))
	);
	const inlineTheme = '[style*="light-dark(" i]';
	if (!hasTheme && !root.matches(inlineTheme) && !root.querySelector(inlineTheme)) return null;
	return { root, header, content, styles };
}
