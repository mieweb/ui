'use client';

import * as React from 'react';
import { useMessages } from '../../utils/messages';
import type { FileRef } from '@mieweb/pulse-embed';
import {
  MediaPlayer,
  type MediaPlayerProps,
  type MediaPlayerRef,
} from '../MediaPlayer';

export interface PulsePlayerProps extends Omit<
  MediaPlayerProps,
  'src' | 'kind'
> {
  /** The WebView URL of a draft export or an unacknowledged file result. */
  file: Pick<FileRef, 'webUrl'>;
}

/** Play a Pulse export with the existing MediaPlayer controls and millisecond ref API. */
export const PulsePlayer = React.forwardRef<MediaPlayerRef, PulsePlayerProps>(
  function PulsePlayer({ file, ...props }, ref) {
    const m = useMessages();
    // Cordova may withhold a WebView URL. Never fall back to the private native path.
    if (!file.webUrl) {
      return (
        <span role="alert">
          {props.labels?.error ?? m('Video preview unavailable.')}
        </span>
      );
    }
    return <MediaPlayer {...props} ref={ref} kind="video" src={file.webUrl} />;
  }
);

PulsePlayer.displayName = 'PulsePlayer';
