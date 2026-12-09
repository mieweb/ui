// Mounted by the Storybook mobile navigation patch when its bottom bar is visible.
class MobileBuildAge extends HTMLElement {
  private timer?: number;

  connectedCallback() {
    const stamp = document.querySelector<HTMLMetaElement>('meta[name="storybook-built-at"]')?.content;
    if (!stamp || !Number.isFinite(Date.parse(stamp))) return;
    const builtAt = new Date(stamp);
    const time = document.createElement('time');
    time.dateTime = stamp;
    time.title = builtAt.toLocaleString();
    this.replaceChildren(time);

    const relative = new Intl.RelativeTimeFormat(document.documentElement.lang || 'en');
    const update = () => {
      const minutes = Math.max(0, Math.floor((Date.now() - builtAt.getTime()) / 60_000));
      const [amount, unit] = minutes >= 1440 ? [Math.floor(minutes / 1440), 'day'] as const
        : minutes >= 60 ? [Math.floor(minutes / 60), 'hour'] as const : [minutes, 'minute'] as const;
      time.textContent = minutes ? `Built ${relative.format(-amount, unit)}` : 'Built just now';
    };
    update();
    this.timer = window.setInterval(update, 60_000);
  }

  disconnectedCallback() {
    window.clearInterval(this.timer);
  }
}

if (!customElements.get('mieweb-build-age')) {
  customElements.define('mieweb-build-age', MobileBuildAge);
}
