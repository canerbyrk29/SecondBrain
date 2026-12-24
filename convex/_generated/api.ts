import { makeFunctionReference } from "convex/server";
import type { FunctionReference } from "convex/server";

type AnyRef = FunctionReference<any, any, any, any>;

export const internal: {
  notes: {
    getNoteById: AnyRef;
    getNotesForNamespace: AnyRef;
    updateScrapedNote: AnyRef;
    markNoteError: AnyRef;
    saveSupermemoryResult: AnyRef;
    saveChatTurn: AnyRef;
  };
  firecrawl: {
    scrapeUrlNote: AnyRef;
  };
  supermemory: {
    indexNote: AnyRef;
    searchMemories: AnyRef;
  };
} = {
  notes: {
    getNoteById: makeFunctionReference<"query", any, any>("notes:getNoteById"),
    getNotesForNamespace: makeFunctionReference<"query", any, any>("notes:getNotesForNamespace"),
    updateScrapedNote: makeFunctionReference<"mutation", any, any>("notes:updateScrapedNote"),
    markNoteError: makeFunctionReference<"mutation", any, any>("notes:markNoteError"),
    saveSupermemoryResult: makeFunctionReference<"mutation", any, any>("notes:saveSupermemoryResult"),
    saveChatTurn: makeFunctionReference<"mutation", any, any>("notes:saveChatTurn"),
  },
  firecrawl: {
    scrapeUrlNote: makeFunctionReference<"action", any, any>("firecrawl:scrapeUrlNote"),
  },
  supermemory: {
    indexNote: makeFunctionReference<"action", any, any>("supermemory:indexNote"),
    searchMemories: makeFunctionReference<"action", any, any>("supermemory:searchMemories"),
  },
};

export const api: {
  notes: {
    listNotes: AnyRef;
    listTags: AnyRef;
    listChatMessages: AnyRef;
    searchNotes: AnyRef;
    captureNote: AnyRef;
    deleteNote: AnyRef;
    askSecondBrain: AnyRef;
  };
} = {
  notes: {
    listNotes: makeFunctionReference<"query", any, any>("notes:listNotes"),
    listTags: makeFunctionReference<"query", any, any>("notes:listTags"),
    listChatMessages: makeFunctionReference<"query", any, any>("notes:listChatMessages"),
    searchNotes: makeFunctionReference<"query", any, any>("notes:searchNotes"),
    captureNote: makeFunctionReference<"mutation", any, any>("notes:captureNote"),
    deleteNote: makeFunctionReference<"mutation", any, any>("notes:deleteNote"),
    askSecondBrain: makeFunctionReference<"action", any, any>("notes:askSecondBrain"),
  },
};
