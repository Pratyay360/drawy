import * as Sentry from "@sentry/tanstackstart-react";

export function startConversation(conversationId: string): void {
    Sentry.setConversationId(conversationId);
}

export function endConversation(): void {
    Sentry.setConversationId(null);
}

export function identifyConversationUser(user: {
    id?: string;
    email?: string;
    username?: string;
}): void {
    Sentry.setUser(user);
}