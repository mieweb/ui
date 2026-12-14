# PR #859 ChatComposer walkthrough evidence

These 23 screenshots were captured from the deployed PR preview at
https://2a6d4687.ui-6d0.pages.dev for code revision
55ff135fb11c5efc3d054fca29862d18b233ad3f.

The numbered images follow the reviewer walkthrough posted on PR #859. They
cover the direct ChatComposer examples, the three production mounts
(MessageThread, AIChat, and SuperChat), and their inbox, floating, Ozwell, and
voice wrappers. CaptureDocument uses its existing mock scanner. The six-page
mobile example uses synthetic SVG pages uploaded through the real file input.
Voice screenshots demonstrate composition, not microphone/transcription success.
The Hey Ozwell screenshot shows the inactive entry point before activation.

Desktop captures use 1100 x 820, except the three focused direct-composer
captures at 800 x 520. Mobile captures use 390 x 844 or 320 x 568. Full-page
capture can extend a desktop image beyond the viewport height.

Screenshots are evidence, not visual regression baselines. Automated verification
and hardware-dependent limitations are documented separately in the PR comment.
