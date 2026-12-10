import * as React from 'react';
import { Check, ChevronDown, Clock, Users } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SuperChatInbox } from './index';
import { createReferencesPlugin } from './plugins';
import type { SuperChatRenderMessageMedia } from './types';
import { fullHeightChat } from '../../../.storybook/full-height';
import { getSampleVideo } from '../AudioPlayer/sampleVideo';
import { Button } from '../Button';
import { ButtonGroup } from '../ButtonGroup';
import { Dropdown, DropdownItem } from '../Dropdown';
import { Text } from '../Text';
import { PersonIcon, sampleTriggers } from '../ReferenceChip/storyData';
import {
  GROUP_BY_LABELS,
  VIEWER_ID,
  groupUpdates,
  isNoticeMedia,
  noticeIdOf,
  olderPosts,
  updatePosts,
  withWorkingTimer,
  type GroupBy,
  type UpdatePost,
} from './teamUpdatesStoryData';

// ============================================================================
// Meta
// ============================================================================

const SEND_LATER = 'send-later';
const GROUP_BY_OPTIONS = Object.keys(GROUP_BY_LABELS) as GroupBy[];

interface TeamUpdatesInboxProps {
  /** How the feed is cut into conversations. */
  groupBy: GroupBy;
  /** The feed, before grouping. */
  posts: UpdatePost[];
  /** Whether "Load older updates" fails, to show the retry. */
  loadOlderFails: boolean;
}

const meta: Meta<TeamUpdatesInboxProps> = {
  id: 'superchat-team-updates',
  title: 'Modules/SuperChat/Team Updates',
  tags: ['autodocs', 'scope:application-local', 'maturity:experimental'],
  argTypes: {
    groupBy: {
      control: 'inline-radio',
      options: GROUP_BY_OPTIONS,
      description: 'How the host cuts the feed into conversations.',
    },
    posts: { control: false },
    loadOlderFails: {
      control: 'boolean',
      description: 'Make the list footer’s “Load older updates” fail once.',
    },
  },
  parameters: {
    layout: 'fullscreen',
    githubSourceFooter: false,
    mobilePreview: { mode: 'standalone' },
    docs: {
      description: {
        component: [
          'A team’s running feed of updates as a `SuperChatInbox`, the way an app',
          'wires one: the **host** groups its posts into conversations (by day,',
          'person or ticket), and `SuperChatInbox` only sees the result. Nothing',
          'here is new library API; it is a recipe over the existing extension points:',
          '',
          '- `listHeader`: a “Group by” menu that re-cuts the feed',
          '- `listFooter`: a “Load older updates” control (loading, failed, all caught up)',
          '- `renderPlugins`: [`createReferencesPlugin`] chips for people and tickets,',
          '  wrapped with a host plugin that draws a running timer beside a ticket',
          '- `renderMessageMedia`: a host card (Approve / Decline) inside a message',
          '- `composerProps`: `leadingSlot` (where the post goes), `triggers` (`@` and',
          '  `#` references) and `sendOptions` (“Send later”)',
          '- `type: "system"` messages for clock-in and clock-out lines, `files`,',
          '  `media` (video), `editedAt` and `scheduledFor`',
        ].join('\n'),
      },
    },
  },
};

export default meta;
type Story = StoryObj<TeamUpdatesInboxProps>;

// ============================================================================
// Host wiring
// ============================================================================

type Answer = 'approved' | 'declined';
const AnswersContext = React.createContext<{
  answers: Record<string, Answer>;
  answer: (id: string, answer: Answer) => void;
}>({ answers: {}, answer: () => {} });

/** A request the reader answers where they read it. */
function NoticeCard({ id }: { id: string }) {
  const { answers, answer } = React.useContext(AnswersContext);
  const answered = answers[id];
  return (
    <div className="mt-2 p-1">
      {answered ? (
        <Text size="sm" variant="muted" role="status">
          {answered === 'approved' ? 'Approved' : 'Declined'}
        </Text>
      ) : (
        <ButtonGroup aria-label="Answer this request" className="justify-start">
          <Button size="sm" onClick={() => answer(id, 'approved')}>
            Approve
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => answer(id, 'declined')}
          >
            Decline
          </Button>
        </ButtonGroup>
      )}
    </div>
  );
}

// Stable, as SuperChat asks: the card reads its answer from context.
const renderMessageMedia: SuperChatRenderMessageMedia = ({ attachment }) =>
  isNoticeMedia(attachment) ? <NoticeCard id={noticeIdOf(attachment)} /> : null;

const personIcon = (reference: { kind: string; label: string }) =>
  reference.kind === 'person' ? (
    <PersonIcon name={reference.label.replace(/^@/, '')} />
  ) : undefined;

const renderPlugins = [
  withWorkingTimer(
    createReferencesPlugin({ triggers: sampleTriggers, icon: personIcon })
  ),
];

type LoadOlder = 'idle' | 'loading' | 'failed' | 'done';

function LoadOlderFooter({
  state,
  onLoad,
}: {
  state: LoadOlder;
  onLoad: () => void;
}) {
  if (state === 'done') {
    return (
      <Text size="xs" variant="muted" className="p-3 text-center">
        You’re all caught up.
      </Text>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1 p-3">
      {state === 'failed' && (
        <Text size="xs" variant="destructive" role="alert">
          Couldn’t load older updates.
        </Text>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={state === 'loading'}
        onClick={onLoad}
      >
        {state === 'loading'
          ? 'Loading…'
          : state === 'failed'
            ? 'Retry'
            : 'Load older updates'}
      </Button>
    </div>
  );
}

function GroupByMenu({
  value,
  onChange,
}: {
  value: GroupBy;
  onChange: (next: GroupBy) => void;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="px-3 pb-2">
      <Dropdown
        open={open}
        onOpenChange={setOpen}
        trigger={
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-between"
            aria-label={`Group by: ${GROUP_BY_LABELS[value]}`}
          >
            <span className="truncate">Group by: {GROUP_BY_LABELS[value]}</span>
            <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Button>
        }
      >
        {GROUP_BY_OPTIONS.map((option) => (
          <DropdownItem
            key={option}
            icon={
              option === value ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <span className="inline-block h-4 w-4" />
              )
            }
            onClick={() => {
              onChange(option);
              // DropdownItem doesn't close its menu on its own.
              setOpen(false);
            }}
          >
            {GROUP_BY_LABELS[option]}
          </DropdownItem>
        ))}
      </Dropdown>
    </div>
  );
}

/** A day older than the sample feed, so "Load older" has something to bring. */
function TeamUpdatesInbox({
  groupBy: initialGroupBy,
  posts: initialPosts,
  loadOlderFails,
}: TeamUpdatesInboxProps) {
  const [groupBy, setGroupBy] = React.useState(initialGroupBy);
  const [posts, setPosts] = React.useState(initialPosts);
  const [olderState, setOlderState] = React.useState<LoadOlder>('idle');
  const [answers, setAnswers] = React.useState<Record<string, Answer>>({});
  const [videoUrl, setVideoUrl] = React.useState('');
  const [activeId, setActiveId] = React.useState<string | undefined>();
  const failedOnce = React.useRef(false);

  React.useEffect(() => setGroupBy(initialGroupBy), [initialGroupBy]);
  React.useEffect(() => setPosts(initialPosts), [initialPosts]);
  React.useEffect(() => {
    let cancelled = false;
    void getSampleVideo().then((url) => !cancelled && setVideoUrl(url));
    return () => {
      cancelled = true;
    };
  }, []);

  const conversations = React.useMemo(
    () => groupUpdates(posts, groupBy, videoUrl),
    [posts, groupBy, videoUrl]
  );

  // The open conversation belongs to a grouping: fall back to the newest one
  // when the grouping changes, or when it has no conversations yet.
  const active = conversations.some((c) => c.id === activeId)
    ? activeId
    : conversations[0]?.id;
  const activeTitle =
    conversations.find((c) => c.id === active)?.title ?? 'Today';

  const loadOlder = () => {
    setOlderState('loading');
    window.setTimeout(() => {
      if (loadOlderFails && !failedOnce.current) {
        failedOnce.current = true;
        setOlderState('failed');
        return;
      }
      setPosts((prev) => [...olderPosts, ...prev]);
      setOlderState('done');
    }, 700);
  };

  return (
    <AnswersContext.Provider
      value={{
        answers,
        answer: (id, answer) =>
          setAnswers((prev) => ({ ...prev, [id]: answer })),
      }}
    >
      <SuperChatInbox
        className="w-full"
        conversations={conversations}
        activeConversationId={active}
        onConversationOpened={(conversation) => setActiveId(conversation.id)}
        currentParticipantId={VIEWER_ID}
        virtualized
        resizableSidebar
        defaultMobileView="chat"
        listTitle="Updates"
        listHeader={<GroupByMenu value={groupBy} onChange={setGroupBy} />}
        listFooter={<LoadOlderFooter state={olderState} onLoad={loadOlder} />}
        renderPlugins={renderPlugins}
        renderMessageMedia={renderMessageMedia}
        composerProps={{
          layout: 'stacked',
          placeholder: 'Share an update…',
          triggers: sampleTriggers,
          sendOptions: [
            {
              id: SEND_LATER,
              label: 'Send later',
              icon: <Clock className="h-4 w-4" aria-hidden="true" />,
            },
          ],
          // Where the post goes: here, the open conversation.
          leadingSlot: (
            <Button
              variant="outline"
              size="sm"
              aria-label={`This post goes to ${activeTitle}`}
              className="max-w-full"
            >
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">To: {activeTitle}</span>
            </Button>
          ),
        }}
        onMessageSent={(text, { sendOption }) => {
          const now = new Date();
          setPosts((prev) => [
            ...prev,
            {
              id: `sent-${now.getTime()}`,
              authorId: VIEWER_ID,
              kind: 'update',
              time: now.toISOString(),
              text,
              ...(sendOption === SEND_LATER
                ? {
                    scheduledFor: new Date(
                      now.getTime() + 3_600_000
                    ).toISOString(),
                  }
                : {}),
            },
          ]);
        }}
      />
    </AnswersContext.Provider>
  );
}

// ============================================================================
// Stories
// ============================================================================

const baseArgs = {
  groupBy: 'day' as GroupBy,
  posts: updatePosts,
  loadOlderFails: false,
};

const pageStory = {
  decorators: [fullHeightChat],
  render: (args: TeamUpdatesInboxProps) => <TeamUpdatesInbox {...args} />,
};

export const Playground: Story = {
  ...pageStory,
  args: baseArgs,
  parameters: {
    docs: {
      description: {
        story:
          'Open a conversation, switch “Group by”, answer the request, @-mention a person or `#`-link a ticket, send, or choose “Send later” from the send menu.',
      },
    },
  },
};

export const GroupedByPerson: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'person' },
};

export const GroupedByTicket: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'ticket' },
};

export const AllUpdates: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'all' },
};

export const EmptyFeed: Story = {
  ...pageStory,
  args: { ...baseArgs, posts: [] },
  parameters: {
    docs: {
      description: {
        story:
          'No posts yet: the list and thread are empty and the composer still works.',
      },
    },
  },
};

export const LoadOlderFails: Story = {
  ...pageStory,
  args: { ...baseArgs, loadOlderFails: true },
  parameters: {
    docs: {
      description: {
        story:
          'The first “Load older updates” fails and offers Retry; the second succeeds.',
      },
    },
  },
};
