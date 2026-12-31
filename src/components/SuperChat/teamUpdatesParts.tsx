import * as React from 'react';
import {
  Bell,
  BellOff,
  Check,
  Clock,
  Hash,
  MoreHorizontal,
  Plus,
  Search,
  Users,
} from 'lucide-react';
import { Button } from '../Button';
import { ButtonGroup } from '../ButtonGroup';
import { Checkbox } from '../Checkbox';
import { Dropdown, DropdownItem, DropdownLabel } from '../Dropdown';
import { Input } from '../Input';
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
} from '../Modal';
import { Radio, RadioGroup } from '../Radio';
import { Select } from '../Select';
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetHeader,
  SheetTitle,
} from '../Sheet';
import { Text } from '../Text';
import type { SuperChatComposerHandle } from './index';
import {
  GROUP_BY_DESCRIPTIONS,
  GROUP_BY_LABELS,
  NOTIFY_LEVELS,
  PERSONAL_VIEW,
  teamMembers,
  teams,
  topicTitle,
  type GroupBy,
  type NotifyLevel,
  type Topic,
  type UpdatePost,
} from './teamUpdatesStoryData';

/**
 * The controls Huddle puts around the inbox, built from library parts and
 * placed through the inbox's own slots: `listHeader` (team and Group by),
 * `search`, `onNewConversation`, `headerActions` (bell and the conversation
 * menu) and `composerProps.leadingSlot` (destination, Ticket, Scheduled). What
 * each does here acts on the story's fixtures; the app's versions call its API.
 */

// ============================================================================
// List header: Team and Group by
// ============================================================================

const GROUP_BY_OPTIONS = (Object.keys(GROUP_BY_LABELS) as GroupBy[]).map(
  (value) => ({
    value,
    label: GROUP_BY_LABELS[value],
    description: GROUP_BY_DESCRIPTIONS[value],
  })
);

const TEAM_OPTIONS = [
  { value: PERSONAL_VIEW, label: 'Personal' },
  ...teams.map((team) => ({ value: team.id, label: team.name })),
];

export function ListControls({
  query,
  onQueryChange,
  onNewConversation,
  teamId,
  onTeamChange,
  groupBy,
  onGroupByChange,
  noMatches,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  /** Left out where there is no team to add a conversation to. */
  onNewConversation?: () => void;
  teamId: string;
  onTeamChange: (teamId: string) => void;
  groupBy: GroupBy;
  onGroupByChange: (groupBy: GroupBy) => void;
  /** A search that finds nothing says so, as Huddle does. */
  noMatches: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 px-3 pb-2">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute start-3 top-1/2 z-10 h-4 w-4 -translate-y-1/2"
          />
          <Input
            label="Search posts"
            hideLabel
            size="sm"
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search posts, people, tickets, dates…"
            className="ps-9"
          />
        </div>
        {onNewConversation && (
          <Button
            variant="outline"
            size="icon"
            aria-label="New conversation"
            title="New conversation"
            onClick={onNewConversation}
            className="shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Select
          label="Team"
          labelVariant="floating"
          size="sm"
          value={teamId}
          onValueChange={onTeamChange}
          options={TEAM_OPTIONS}
        />
        <Select
          label="Group by"
          labelVariant="floating"
          size="sm"
          value={groupBy}
          onValueChange={(next) => onGroupByChange(next as GroupBy)}
          options={GROUP_BY_OPTIONS}
        />
      </div>
      {noMatches && (
        <Text as="p" variant="muted" size="xs" role="status">
          No matching posts
        </Text>
      )}
    </div>
  );
}

// ============================================================================
// "+" New conversation
// ============================================================================

export function NewConversationDialog({
  open,
  onOpenChange,
  teamId,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The team a new conversation belongs to. */
  teamId: string;
  onCreate: (topic: Topic) => void;
}) {
  const [kind, setKind] = React.useState<'group' | 'direct'>('group');
  const [name, setName] = React.useState('');
  const [members, setMembers] = React.useState<string[]>([]);
  const [person, setPerson] = React.useState('');
  const teammates = teamMembers.filter((member) => member.id !== 'u-ann');

  const reset = () => {
    setKind('group');
    setName('');
    setMembers([]);
    setPerson('');
  };
  const close = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };
  const complete = kind === 'group' ? name.trim() !== '' : person !== '';

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!complete) return;
    const title =
      kind === 'group'
        ? name.trim()
        : (teamMembers.find((m) => m.id === person)?.name ?? 'Direct message');
    onCreate({
      id: `new-${Date.now()}`,
      teamId,
      kind,
      title,
    });
    close(false);
  };

  return (
    <Modal open={open} onOpenChange={close} size="sm">
      <ModalHeader>
        <ModalTitle>New conversation</ModalTitle>
      </ModalHeader>
      <form onSubmit={submit} noValidate>
        <ModalBody className="space-y-3">
          <RadioGroup
            name="team-updates-new-conversation-kind"
            label="Kind"
            value={kind}
            onValueChange={(next) => setKind(next as 'group' | 'direct')}
          >
            <Radio
              value="group"
              label="Team conversation"
              description="A named conversation with the teammates you pick"
            />
            <Radio
              value="direct"
              label="Direct message"
              description="A private conversation with one teammate"
            />
          </RadioGroup>
          {kind === 'group' ? (
            <>
              <Input
                label="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
                required
              />
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Members</legend>
                {teammates.map((member) => (
                  <Checkbox
                    key={member.id}
                    label={member.name}
                    checked={members.includes(member.id)}
                    onChange={(event) =>
                      setMembers((prev) =>
                        event.target.checked
                          ? [...prev, member.id]
                          : prev.filter((id) => id !== member.id)
                      )
                    }
                  />
                ))}
              </fieldset>
            </>
          ) : (
            <Select
              label="Teammate"
              value={person}
              onValueChange={setPerson}
              options={teammates.map((m) => ({ value: m.id, label: m.name }))}
              placeholder="Choose a teammate"
            />
          )}
        </ModalBody>
        <ModalFooter>
          <ButtonGroup split>
            <Button type="button" variant="ghost" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!complete}>
              Create
            </Button>
          </ButtonGroup>
        </ModalFooter>
      </form>
    </Modal>
  );
}

// ============================================================================
// Header actions: the conversation menu and the notification bell
// ============================================================================

export type RenameMode = 'everyone' | 'me';

export function ConversationMenu({
  topic,
  onRename,
}: {
  topic: Topic;
  onRename: (mode: RenameMode, name: string) => void;
}) {
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [mode, setMode] = React.useState<RenameMode | null>(null);
  const [value, setValue] = React.useState('');
  const title = topicTitle(topic);

  const begin = (next: RenameMode) => {
    setMenuOpen(false);
    setValue(next === 'everyone' ? (topic.label ?? '') : (topic.myLabel ?? ''));
    setMode(next);
  };

  return (
    <>
      <Dropdown
        open={menuOpen}
        onOpenChange={setMenuOpen}
        trigger={
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Options for ${title}`}
            className="shrink-0"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </Button>
        }
      >
        <DropdownItem onClick={() => begin('everyone')}>
          Rename for everyone
        </DropdownItem>
        <DropdownItem onClick={() => begin('me')}>Rename for me</DropdownItem>
      </Dropdown>
      <Modal
        open={mode !== null}
        onOpenChange={(next) => !next && setMode(null)}
        size="sm"
      >
        <ModalHeader>
          <ModalTitle>
            {mode === 'everyone' ? 'Rename for everyone' : 'Rename for me'}
          </ModalTitle>
        </ModalHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (mode) onRename(mode, value.trim());
            setMode(null);
          }}
        >
          <ModalBody className="space-y-3">
            <Input
              label="Name"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={80}
              placeholder={mode === 'me' ? title : undefined}
            />
            {mode === 'me' && (
              <Text as="p" variant="muted" size="xs">
                Only you see this name. Leave it empty to use the shared one.
              </Text>
            )}
          </ModalBody>
          <ModalFooter>
            <ButtonGroup split>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMode(null)}
              >
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </ButtonGroup>
          </ModalFooter>
        </form>
      </Modal>
    </>
  );
}

/** How much of this team's Huddle notifies the viewer. */
export function NotifyMenu({
  teamName,
  level,
  onChange,
}: {
  teamName: string;
  level: NotifyLevel;
  onChange: (level: NotifyLevel) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const current = NOTIFY_LEVELS.find((option) => option.level === level)!;
  const Icon = level === 'mute' ? BellOff : Bell;
  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      placement="bottom-end"
      trigger={
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Notifications for ${teamName}: ${current.label}`}
          className="shrink-0"
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </Button>
      }
    >
      <DropdownLabel>Notify me about {teamName}</DropdownLabel>
      {NOTIFY_LEVELS.map((option) => (
        <DropdownItem
          key={option.level}
          icon={
            option.level === level ? (
              <Check className="h-4 w-4" aria-hidden="true" />
            ) : (
              <span className="inline-block h-4 w-4" />
            )
          }
          onClick={() => {
            onChange(option.level);
            setOpen(false);
          }}
        >
          <span className="flex flex-col">
            <span>{option.label}</span>
            <Text as="span" variant="muted" size="xs">
              {option.description}
            </Text>
          </span>
        </DropdownItem>
      ))}
    </Dropdown>
  );
}

// ============================================================================
// Composer: where the post goes, Ticket, Scheduled
// ============================================================================

const KIND_HEADINGS: Record<Topic['kind'], string> = {
  workday: 'Workdays',
  group: 'Conversations',
  direct: 'Direct messages',
};

export function DestinationMenu({
  options,
  current,
  onChoose,
}: {
  options: Topic[];
  current: Topic | undefined;
  onChoose: (topicId: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const label = current ? `To: ${topicTitle(current)}` : 'Choose where to post';
  return (
    <Dropdown
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button
          variant="outline"
          size="sm"
          aria-label={`${label}. Choose where this post goes`}
          className="max-w-full"
        >
          <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </Button>
      }
    >
      {(['workday', 'group', 'direct'] as const).flatMap((kind) => {
        const ofKind = options.filter((topic) => topic.kind === kind);
        return ofKind.length === 0
          ? []
          : [
              <DropdownLabel key={kind}>{KIND_HEADINGS[kind]}</DropdownLabel>,
              ...ofKind.map((topic) => (
                <DropdownItem
                  key={topic.id}
                  icon={
                    topic.id === current?.id ? (
                      <Check className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <span className="inline-block h-4 w-4" />
                    )
                  }
                  onClick={() => {
                    onChoose(topic.id);
                    setOpen(false);
                  }}
                >
                  {topicTitle(topic)}
                </DropdownItem>
              )),
            ];
      })}
    </Dropdown>
  );
}

/**
 * Types `#` at the caret as typing would, so the composer's `#` trigger opens
 * its ticket list; `appendText` only edits the draft, which doesn't. A `#`
 * after a word needs a space first, as a trigger counts only after whitespace.
 */
export function TicketButton({
  composerRef,
}: {
  composerRef: React.RefObject<SuperChatComposerHandle | null>;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        composerRef.current?.focus();
        const field = document.activeElement;
        const before =
          field instanceof HTMLTextAreaElement
            ? field.value.slice(0, field.selectionStart ?? field.value.length)
            : '';
        const text = before !== '' && !/\s$/.test(before) ? ' #' : '#';
        if (!document.execCommand('insertText', false, text)) {
          composerRef.current?.appendText('#');
        }
      }}
    >
      <Hash className="h-4 w-4" aria-hidden="true" />
      Ticket
    </Button>
  );
}

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

/** "Scheduled (n)" opening a sheet of the viewer's waiting posts; hidden when there are none. */
export function ScheduledPostsButton({
  posts,
  onSendNow,
  onDelete,
}: {
  posts: UpdatePost[];
  onSendNow: (post: UpdatePost) => void;
  onDelete: (post: UpdatePost) => void;
}) {
  const [open, setOpen] = React.useState(false);
  if (posts.length === 0 && !open) return null;
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={`${posts.length} scheduled posts`}
        onClick={() => setOpen(true)}
      >
        <Clock className="h-4 w-4" aria-hidden="true" />
        Scheduled ({posts.length})
      </Button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        side="end"
        aria-label="Scheduled posts"
      >
        <SheetHeader>
          <SheetTitle>Scheduled posts</SheetTitle>
          <SheetClose />
        </SheetHeader>
        <SheetBody className="space-y-3">
          {posts.length === 0 && (
            <Text size="sm" variant="muted">
              Nothing is waiting to be sent.
            </Text>
          )}
          {posts.map((post) => (
            <div key={post.id} className="space-y-2 rounded-lg border p-3">
              <Text size="xs" variant="muted">
                Sends {post.scheduledFor ? formatWhen(post.scheduledFor) : ''}
              </Text>
              <Text size="sm">{post.text}</Text>
              <ButtonGroup>
                <Button size="sm" onClick={() => onSendNow(post)}>
                  Send now
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onDelete(post)}
                >
                  Delete
                </Button>
              </ButtonGroup>
            </div>
          ))}
        </SheetBody>
      </Sheet>
    </>
  );
}
