module.exports = () => ({
  postcssPlugin: "safari-placeholder",
  OnceExit(root) {
    root.walkAtRules("supports", (rule) => {
      if (!rule.params.includes("-apple-pay-button")) return;
      const [placeholder] = rule.nodes ?? [];
      if (placeholder?.type !== "rule" || placeholder.selector !== "::placeholder") return;
      let mixesCurrentColor = false;
      rule.walkDecls("color", (decl) => {
        const selector = decl.parent.selector ?? decl.parent.parent?.selector;
        if (selector === "::placeholder" && /^color-mix\([^)]*currentcolor/i.test(decl.value)) {
          mixesCurrentColor = true;
        }
      });
      if (!mixesCurrentColor) return;

      // Older WebKit builds can hang when applying Tailwind's currentColor mix to a placeholder.
      const fallback = placeholder.clone({ nodes: [] });
      fallback.append({ prop: "color", value: "currentColor" }, { prop: "opacity", value: "0.5" });
      rule.replaceWith(fallback);
    });
  },
});

module.exports.postcss = true;
