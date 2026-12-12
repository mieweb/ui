import * as React from 'react';
import { Clock } from 'lucide-react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { SuperChatInbox } from './index';
import type { SuperChatComposerHandle } from './index';
import { createReferencesPlugin } from './plugins';
import type { SuperChatRenderMessageMedia } from './types';
import { fullHeightChat } from '../../../.storybook/full-height';
import { getSampleVideo } from '../AudioPlayer/sampleVideo';
import { Button } from '../Button';
import { ButtonGroup } from '../ButtonGroup';
import { Text } from '../Text';
import { PersonIcon, sampleTriggers } from '../ReferenceChip/storyData';
import {
  ConversationMenu,
  DestinationMenu,
  ListControls,
  NewConversationDialog,
  NotifyMenu,
  ScheduledPostsButton,
  TicketButton,
  type RenameMode,
} from './teamUpdatesParts';
import {
  GROUP_BY_LABELS,
  PERSONAL_VIEW,
  VIEWER_ID,
  groupUpdates,
  isNoticeMedia,
  noticeIdOf,
  olderPosts,
  olderTopics,
  postsInView,
  searchConversations,
  teams,
  topics as initialTopics,
  updatePosts,
  withWorkingTimer,
  type GroupBy,
  type NotifyLevel,
  type Topic,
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
  /** The team shown, or Personal for the viewer's own posts. */
  teamId: string;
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
    teamId: {
      control: 'select',
      options: [PERSONAL_VIEW, ...teams.map((team) => team.id)],
      description: 'The team shown; Personal is the viewer’s own posts.',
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
          'wires one: the **host** groups its posts into conversations (by',
          'conversation, session, author or ticket) and `SuperChatInbox` only sees',
          'the result. Nothing here is new library API; every control sits in an',
          'existing slot:',
          '',
          '- `listHeader` (with `listTitle={null}`): the search box with the “+” new',
          '  conversation button beside it, then the Team and Group by `Select`s (options',
          '  carry a `description`). The library’s own `search` and `onNewConversation`',
          '  put the box and the “+” in separate rows; a host that wants them side by',
          '  side places both here',
          '- `listConversations`: the filtered list, so the open conversation stays open',
          '  while searching',
          '- `headerActions`: the notification bell and the conversation menu (rename)',
          '- `listFooter`: “Load older updates” (loading, failed with Retry, all caught up)',
          '- `composerProps`: `leadingSlot` (where the post goes, Ticket, Scheduled),',
          '  `triggers` (`@` and `#` references) and `sendOptions` (“Send later”)',
          '- `renderPlugins`: reference chips, plus a host plugin drawing a running',
          '  timer beside a ticket',
          '- `renderMessageMedia`: a host card (Approve / Decline) inside a message',
          '- messages: `type: "system"` clock lines, `files`, `media` (video),',
          '  `editedAt` and `scheduledFor`',
          '',
          'Not in the library, so not here: Huddle’s Catch up walk-through, its',
          'Pulse video recorder, and renaming from a conversation’s row in the list.',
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

const CONVERSATION_PREFIX = 'conversation:';

function TeamUpdatesInbox({
  groupBy: initialGroupBy,
  teamId: initialTeamId,
  posts: initialPosts,
  loadOlderFails,
}: TeamUpdatesInboxProps) {
  const [groupBy, setGroupBy] = React.useState(initialGroupBy);
  const [teamId, setTeamId] = React.useState(initialTeamId);
  const [posts, setPosts] = React.useState(initialPosts);
  const [allTopics, setAllTopics] = React.useState(initialTopics);
  const [query, setQuery] = React.useState('');
  const [olderState, setOlderState] = React.useState<LoadOlder>('idle');
  const [answers, setAnswers] = React.useState<Record<string, Answer>>({});
  const [notify, setNotify] = React.useState<Record<string, NotifyLevel>>({});
  const [videoUrl, setVideoUrl] = React.useState('');
  const [activeId, setActiveId] = React.useState<string | undefined>();
  const [destinationId, setDestinationId] = React.useState<string | null>(null);
  const [newOpen, setNewOpen] = React.useState(false);
  const composerRef = React.useRef<SuperChatComposerHandle>(null);
  const failedOnce = React.useRef(false);

  React.useEffect(() => setGroupBy(initialGroupBy), [initialGroupBy]);
  React.useEffect(() => setTeamId(initialTeamId), [initialTeamId]);
  React.useEffect(() => setPosts(initialPosts), [initialPosts]);
  React.useEffect(() => {
    let cancelled = false;
    void getSampleVideo().then((url) => !cancelled && setVideoUrl(url));
    return () => {
      cancelled = true;
    };
  }, []);

  const conversations = React.useMemo(
    () => groupUpdates(posts, groupBy, videoUrl, allTopics, teamId),
    [posts, groupBy, videoUrl, allTopics, teamId]
  );
  const listConversations = React.useMemo(
    () => searchConversations(conversations, query, groupBy),
    [conversations, query, groupBy]
  );

  // The open conversation belongs to a grouping and team: fall back to the
  // first one listed when either changes or the search hides it.
  const active = conversations.some((c) => c.id === activeId)
    ? activeId
    : (listConversations[0] ?? conversations[0])?.id;

  const topicsInView =
    teamId === PERSONAL_VIEW
      ? allTopics
      : allTopics.filter((topic) => topic.teamId === teamId);
  const activeTopic =
    groupBy === 'conversation' && active
      ? allTopics.find(
          (topic) => topic.id === active.slice(CONVERSATION_PREFIX.length)
        )
      : undefined;
  // Where a post goes: the one picked, else the conversation being read, else
  // the team's latest workday.
  const destination =
    topicsInView.find((topic) => topic.id === destinationId) ??
    activeTopic ??
    [...topicsInView].reverse().find((topic) => topic.kind === 'workday') ??
    topicsInView[0];

  const team = teams.find((t) => t.id === teamId);
  const scheduled = postsInView(posts, teamId).filter(
    (post) => post.scheduledFor && post.authorId === VIEWER_ID
  );

  const loadOlder = () => {
    setOlderState('loading');
    window.setTimeout(() => {
      if (loadOlderFails && !failedOnce.current) {
        failedOnce.current = true;
        setOlderState('failed');
        return;
      }
      setPosts((prev) => [...olderPosts, ...prev]);
      setAllTopics((prev) => [...olderTopics, ...prev]);
      setOlderState('done');
    }, 700);
  };

  const rename = (topic: Topic, mode: RenameMode, name: string) =>
    setAllTopics((prev) =>
      prev.map((t) =>
        t.id === topic.id
          ? {
              ...t,
              [mode === 'everyone' ? 'label' : 'myLabel']: name || undefined,
            }
          : t
      )
    );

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
        listConversations={listConversations}
        activeConversationId={active}
        onConversationOpened={(conversation) => setActiveId(conversation.id)}
        currentParticipantId={VIEWER_ID}
        virtualized
        resizableSidebar
        defaultSidebarWidth={340}
        defaultMobileView="chat"
        listTitle={null}
        listHeader={
          <ListControls
            query={query}
            onQueryChange={setQuery}
            // A new conversation belongs to a team, so Personal has none.
            onNewConversation={
              teamId === PERSONAL_VIEW ? undefined : () => setNewOpen(true)
            }
            teamId={teamId}
            onTeamChange={setTeamId}
            groupBy={groupBy}
            onGroupByChange={setGroupBy}
            noMatches={query.trim() !== '' && listConversations.length === 0}
          />
        }
        listFooter={<LoadOlderFooter state={olderState} onLoad={loadOlder} />}
        headerActions={
          <>
            {team && (
              <NotifyMenu
                teamName={team.name}
                level={notify[team.id] ?? 'all'}
                onChange={(level) =>
                  setNotify((prev) => ({ ...prev, [team.id]: level }))
                }
              />
            )}
            {activeTopic && (
              <ConversationMenu
                topic={activeTopic}
                onRename={(mode, name) => rename(activeTopic, mode, name)}
              />
            )}
          </>
        }
        renderPlugins={renderPlugins}
        renderMessageMedia={renderMessageMedia}
        composerRef={composerRef}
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
          leadingSlot: (
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <DestinationMenu
                options={topicsInView}
                current={destination}
                onChoose={setDestinationId}
              />
              {teamId !== PERSONAL_VIEW && (
                <TicketButton composerRef={composerRef} />
              )}
              <ScheduledPostsButton
                posts={scheduled}
                onSendNow={(post) =>
                  setPosts((prev) =>
                    prev.map((p) =>
                      p.id === post.id
                        ? {
                            ...p,
                            scheduledFor: undefined,
                            time: new Date().toISOString(),
                          }
                        : p
                    )
                  )
                }
                onDelete={(post) =>
                  setPosts((prev) => prev.filter((p) => p.id !== post.id))
                }
              />
            </div>
          ),
        }}
        onMessageSent={(text, { sendOption }) => {
          if (!destination) return;
          const now = new Date();
          setPosts((prev) => [
            ...prev,
            {
              id: `sent-${now.getTime()}`,
              teamId: destination.teamId,
              conversationId: destination.id,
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
      <NewConversationDialog
        open={newOpen}
        onOpenChange={setNewOpen}
        teamId={teamId}
        onCreate={(topic) => {
          setAllTopics((prev) => [...prev, topic]);
          setGroupBy('conversation');
          setActiveId(`conversation:${topic.id}`);
        }}
      />
    </AnswersContext.Provider>
  );
}

// ============================================================================
// Stories
// ============================================================================

const baseArgs = {
  groupBy: 'conversation' as GroupBy,
  teamId: 'alpha',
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
          'Search, switch team or “Group by”, open “+” for a new conversation, use the bell and “⋯” (rename) in the header, answer the request, `@`-mention a person or press Ticket to link one, send, or choose “Send later” from the send menu.',
      },
    },
  },
};

export const GroupedBySession: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'session' },
};

export const GroupedByAuthor: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'person' },
};

export const GroupedByTicket: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'ticket' },
};

export const AllPosts: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'all' },
};

export const PersonalView: Story = {
  ...pageStory,
  args: { ...baseArgs, groupBy: 'all', teamId: PERSONAL_VIEW },
  parameters: {
    docs: {
      description: {
        story:
          'Personal shows only the viewer’s own posts across teams; there is no team to notify or add a conversation to, so the bell and “+” are left out.',
      },
    },
  },
};

export const EmptyFeed: Story = {
  ...pageStory,
  args: { ...baseArgs, posts: [] },
  parameters: {
    docs: {
      description: {
        story:
          'No posts yet: the conversations list empty and the composer still works.',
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
