export function letBrowserPaint() {
  if (document.hidden) return new Promise(resolve => setTimeout(resolve, 0));
  return new Promise(resolve => {
    const fallback = setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      clearTimeout(fallback);
      setTimeout(resolve, 0);
    });
  });
}
