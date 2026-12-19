import * as React from 'react';
import type { Decorator } from '@storybook/react-vite';
import { SuperChat } from './SuperChat';
import { SuperChatConversations } from './SuperChatConversations';
import { SuperChatInbox } from './SuperChatInbox';
import type { SuperChatConversation } from './types';

const TeamHubContext = React.createContext(false);

export const withSuperChatLayout: Decorator = (Story, { globals }) => (
  <TeamHubContext.Provider value={globals.superChatLayout === 'team-hub'}>
    <Story />
  </TeamHubContext.Provider>
);

function getGroup(conversation: SuperChatConversation): 'channel' | 'direct' {
  return conversation.participants.length === 2 &&
    conversation.participants.every(({ kind }) => kind === 'human')
    ? 'direct'
    : 'channel';
}

const workspace = { getGroup };

export function StorySuperChat(props: React.ComponentProps<typeof SuperChat>) {
  const teamHub = React.useContext(TeamHubContext);
  return (
    <SuperChat
      {...props}
      workspace={
        props.workspace ??
        (teamHub
          ? { channel: getGroup(props.conversation) === 'channel' }
          : undefined)
      }
    />
  );
}

export function StorySuperChatInbox(
  props: React.ComponentProps<typeof SuperChatInbox>
) {
  const teamHub = React.useContext(TeamHubContext);
  return (
    <SuperChatInbox
      {...props}
      workspace={props.workspace ?? (teamHub ? workspace : undefined)}
    />
  );
}

export function StorySuperChatConversations(
  props: React.ComponentProps<typeof SuperChatConversations>
) {
  const teamHub = React.useContext(TeamHubContext);
  return (
    <SuperChatConversations
      {...props}
      workspace={props.workspace ?? (teamHub ? workspace : undefined)}
    />
  );
}
