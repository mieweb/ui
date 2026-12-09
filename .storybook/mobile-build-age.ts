// Mounted by the Storybook mobile navigation patch when its bottom bar is visible.
class MobileBuildAge extends HTMLElement {
  private timer?: number;

  connectedCallback() {
    const stamp = document.querySelector<HTMLMetaElement>('meta[name="storybook-built-at"]')?.content;
    if (!stamp || !Number.isFinite(Date.parse(stamp))) return;
    const builtAt = new Date(stamp);
    const time = document.createElement('time');
    time.dateTime = stamp;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.append(time);

    const details = document.createElement('dialog');
    details.setAttribute('aria-label', 'Build details');
    const exactTime = document.createElement('p');
    exactTime.textContent = builtAt.toLocaleString(undefined, {
      dateStyle: 'full', timeStyle: 'long',
    });
    details.append(exactTime);
    const commit = document.querySelector<HTMLMetaElement>('meta[name="storybook-build-commit"]')?.content;
    if (commit) {
      const hash = document.createElement('code');
      hash.textContent = commit;
      details.append('Commit ', hash);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.onclick = () => details.close();
    details.append(close);
    trigger.onclick = () => details.showModal();
    this.replaceChildren(trigger, details);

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
