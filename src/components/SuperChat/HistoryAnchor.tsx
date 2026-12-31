import * as React from 'react';
import type { SuperChatMessage } from './types';

interface Props {
  threadRef: React.RefObject<HTMLDivElement | null>;
  items: SuperChatMessage[];
}

interface Snapshot {
  content: Element;
  offset: number;
}

/**
 * Only mounted while reading back in an ordinary thread. A layout effect
 * would already see the new rows, including any regrouped sender headers.
 * React keeps the post element keyed by its message ID across a prepend.
 */
export class HistoryAnchor extends React.Component<
  Props,
  unknown,
  Snapshot | null
> {
  getSnapshotBeforeUpdate(previous: Props): Snapshot | null {
    const { items, threadRef } = this.props;
    const thread = threadRef.current;
    if (
      !thread ||
      items.length <= previous.items.length ||
      items.at(-1)?.id !== previous.items.at(-1)?.id
    )
      return null;

    const bounds = thread.getBoundingClientRect();
    const posts = thread.querySelectorAll(
      '[data-slot="superchat-message"], [data-slot="superchat-reference"]'
    );
    // Find the first intersecting post without measuring the whole history.
    let low = 0;
    let high = posts.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (posts[mid].getBoundingClientRect().bottom <= bounds.top)
        low = mid + 1;
      else high = mid;
    }
    const post = posts[low];
    if (
      !post ||
      post.getBoundingClientRect().top - bounds.top >= thread.clientHeight
    )
      return null;

    // Grouping may collapse a wrapped sender name above the text. Keep the
    // content the reader sees steady, including in attachment-only messages.
    const content =
      post.querySelector(
        '[data-slot="superchat-bubble"], [data-slot="superchat-message-attachments"]'
      ) ?? post;
    return {
      content,
      offset: content.getBoundingClientRect().top - bounds.top,
    };
  }

  componentDidUpdate(
    _previous: Props,
    _state: unknown,
    snapshot?: Snapshot | null
  ) {
    const thread = this.props.threadRef.current;
    if (!snapshot || !thread?.contains(snapshot.content)) return;
    // Only compensate for the displacement left after browser scroll anchoring.
    const offset =
      snapshot.content.getBoundingClientRect().top -
      thread.getBoundingClientRect().top;
    thread.scrollTop += offset - snapshot.offset;
  }

  render() {
    return null;
  }
}
