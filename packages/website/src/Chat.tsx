import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  AuiIf,
  ComposerPrimitive,
  MessagePrimitive,
  Suggestions,
  SuggestionPrimitive,
  ThreadPrimitive,
  Tools,
  defineToolkit,
  useAui,
  InMemoryThreadListAdapter,
  useRemoteThreadListRuntime,
} from "@assistant-ui/react";
import type {
  MessageStorageEntry,
  ThreadHistoryAdapter,
  ToolDefinition,
} from "@assistant-ui/react";
import {
  AssistantChatTransport,
  useChatRuntime,
} from "@assistant-ui/react-ai-sdk";
import { MarkdownTextPrimitive } from "@assistant-ui/react-markdown";
import {
  PaperAirplaneIcon,
  PencilSquareIcon,
  XMarkIcon,
} from "@heroicons/react/20/solid";
import CardActions from "@mui/material/CardActions";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import { lastAssistantMessageIsCompleteWithToolCalls } from "ai";
import React, { useMemo } from "react";
import type { Dispatch, FunctionComponent } from "react";
import remarkGfm from "remark-gfm";
import { z } from "zod";

import type { ProofreadingMessage } from "./lintWorker";
import { getMemoSectionTitles, getMemoTitle } from "./useMemo";
import type { Memo, MemosAction } from "./useMemo";
import { read_aloud } from "./Memo/readAlound";

const getMemoParameters = z.object({});
type GetMemoParameters = z.infer<typeof getMemoParameters>;
type GetMemoResult = Pick<Memo, "result" | "text">;

const listOtherMemosParameters = z.object({});
type ListOtherMemosParameters = z.infer<typeof listOtherMemosParameters>;
interface ListOtherMemosResult {
  memos: {
    id: string;
    title: string;
    sectionTitles: string[];
    updatedAt?: string;
  }[];
}

const getOtherMemosParameters = z.object({ ids: z.array(z.string()) });
type GetOtherMemosParameters = z.infer<typeof getOtherMemosParameters>;
interface GetOtherMemosResult {
  memos: Pick<Memo, "id" | "text">[];
}

const setAILintMessagesParameters = z.object({
  messages: z.array(
    z.object({
      line: z.number().min(1).describe("1-based line number"),
      column: z.number().min(1).describe("1-based column number"),
      text: z
        .string()
        .describe("Text at the line/column position, for validation"),
      message: z.string(),
      fix: z
        .object({
          text: z.string().describe("Replacement text for text"),
        })
        .nullable(),
    }),
  ),
});
type SetAILintMessagesParameters = z.infer<typeof setAILintMessagesParameters>;
interface SetAILintMessagesResult {}

export const Chat: FunctionComponent<{
  memo?: Memo;
  memos: Memo[];
  dispatchMemos: Dispatch<MemosAction>;
}> = ({ memo, memos, dispatchMemos }) => {
  // useMemoを入れて安定化する
  // https://www.assistant-ui.com/docs/api-reference/tools
  const toolkit = useMemo(
    () =>
      defineToolkit({
        read_aloud,
        get_memo: {
          type: "frontend",
          description: "文章を取得する",
          parameters: getMemoParameters,
          execute: () => {
            if (!memo) {
              throw new Error("No memo is currently open");
            }
            return { result: memo.result, text: memo.text };
          },
          render: ({ status, isError }) => {
            if (isError) {
              return null;
            }

            return {
              complete: "文章を読みました。",
              incomplete: null,
              "requires-action": null,
              running: null,
            }[status.type];
          },
        } satisfies ToolDefinition<GetMemoParameters, GetMemoResult>,
        list_other_memos: {
          type: "frontend",
          description:
            "他のメモの一覧を取得する。空のセクションタイトルは、セクション間に空行が続いていることを表す。",
          parameters: listOtherMemosParameters,
          execute: () => ({
            memos: memos
              .filter(({ id }) => id !== memo?.id)
              .map((memo) => ({
                id: memo.id,
                title: getMemoTitle(memo),
                sectionTitles: getMemoSectionTitles(memo),
                updatedAt: memo.updatedAt,
              })),
          }),
          render: () => null,
        } satisfies ToolDefinition<
          ListOtherMemosParameters,
          ListOtherMemosResult
        >,
        get_other_memos: {
          type: "frontend",
          description: "指定した他のメモの本文を取得する",
          parameters: getOtherMemosParameters,
          execute: ({ ids }) => ({
            memos: ids.map((id) => {
              const otherMemo = memos.find(
                (otherMemo) => otherMemo.id === id && otherMemo.id !== memo?.id,
              );
              if (!otherMemo) {
                throw new Error(`Unknown other memo id: ${id}`);
              }
              return { id: otherMemo.id, text: otherMemo.text };
            }),
          }),
          render: ({ status, result, isError }) => {
            if (isError) {
              return "メモを読み込めませんでした。";
            }

            return {
              complete:
                result &&
                `メモ${result.memos.map((memo) => `「${getMemoTitle(memo)}」`).join("")}を読みました。`,
              incomplete: null,
              "requires-action": null,
              running: null,
            }[status.type];
          },
        } satisfies ToolDefinition<
          GetOtherMemosParameters,
          GetOtherMemosResult
        >,
        set_ai_lint_messages: {
          type: "frontend",
          description: "AIによる見直し箇所をセットする",
          parameters: setAILintMessagesParameters,
          execute: ({ messages }) => {
            if (!memo) {
              throw new Error("No memo is currently open");
            }

            const errors: string[] = [];

            const aiMessages: ProofreadingMessage[] = messages.flatMap(
              (message) => {
                const lines = memo.text.split("\n");
                const lineText = lines.at(message.line - 1);
                if (lineText === undefined) {
                  errors.push(
                    `line ${message.line}: line out of range (1-${lines.length})`,
                  );
                  return [];
                }

                const graphemes = [
                  ...new Intl.Segmenter().segment(lineText),
                ].map(({ segment }) => segment);
                if (message.column > graphemes.length + 1) {
                  errors.push(
                    `line ${message.line}, column ${message.column}: column out of range (1-${graphemes.length + 1})`,
                  );
                  return [];
                }

                const index =
                  lines
                    .slice(0, message.line - 1)
                    .reduce((sum, line) => sum + line.length + 1, 0) +
                  graphemes.slice(0, message.column - 1).join("").length;

                const actual = memo.text.slice(
                  index,
                  index + message.text.length,
                );

                if (actual !== message.text) {
                  errors.push(
                    `line ${message.line}, column ${message.column}: expected "${message.text}" but found "${actual}"`,
                  );
                  return [];
                }

                return [
                  {
                    ruleId: "ai",
                    message: message.message,
                    index,
                    severity: 0,
                    ...(message.fix && {
                      fix: {
                        range: [index, index + message.text.length],
                        text: message.fix.text,
                      },
                    }),
                  },
                ];
              },
            );

            if (errors.length > 0) {
              throw new Error(
                `
                  Validation failed.
                  Please retry set_ai_lint_messages with correct 1-based line and column values.

                  ${errors.join("\n")}

                  Full text for reference:
                  ${memo.text}
                `,
              );
            }

            dispatchMemos((prevMemos) =>
              prevMemos.map((prevMemo) => {
                if (prevMemo.id !== memo.id) {
                  return prevMemo;
                }

                return {
                  ...prevMemo,
                  result: {
                    ...prevMemo.result,
                    messages: [
                      ...(prevMemo.result?.messages.filter(
                        (message) => message.ruleId !== "ai",
                      ) ?? []),
                      ...aiMessages,
                    ],
                  },
                };
              }),
            );

            return {};
          },
          render: ({ status, isError }) => {
            if (isError) {
              return null;
            }

            return {
              complete: "見直し箇所を表示しました。",
              incomplete: null,
              "requires-action": null,
              running: null,
            }[status.type];
          },
        } satisfies ToolDefinition<
          SetAILintMessagesParameters,
          SetAILintMessagesResult
        >,
      }),
    [memo, memos, dispatchMemos],
  );

  const aui = useAui({
    tools: Tools({ toolkit }),
    suggestions: Suggestions(
      memo
        ? [
            "文章全体を校閲して",
            "OCRや文字起こしを補正して",
            "他のメモとのズレを探して",
            "文章から読み取れる感情を教えて",
            "文章を読み上げ確認したい",
          ]
        : [
            "最近書いたメモを振り返りたい",
            "昔書いたメモを探したい",
            "メモに共通するテーマを教えて",
          ],
    ),
  });

  class SingleThreadListAdapter extends InMemoryThreadListAdapter {
    async fetch(threadId: string) {
      return { remoteId: threadId, status: "regular" as const };
    }
  }

  const history: ThreadHistoryAdapter = {
    load: async () => ({ headId: null, messages: [] }),
    append: async () => {},
    withFormat: (formatAdapter) => {
      type ChatHistoryItem = MessageStorageEntry<
        ReturnType<typeof formatAdapter.encode>
      >;

      const getChatHistory = (): ChatHistoryItem[] =>
        JSON.parse(localStorage.getItem("chatHistory") ?? "[]");
      const setChatHistory = (chatHistoryItems: ChatHistoryItem[]) => {
        localStorage.setItem("chatHistory", JSON.stringify(chatHistoryItems));
      };

      return {
        load: async () => {
          const homeHeadId = localStorage.getItem("homeChatHistoryHeadID");
          const currentHeadId = memo ? memo.chatHistoryHeadID : homeHeadId;
          const chatHistoryItemById = new Map(
            getChatHistory().map((chatHistoryItem) => [
              chatHistoryItem.id,
              chatHistoryItem,
            ]),
          );
          const reachableChatHistoryItemIds = new Set<string>();
          const currentChatHistoryItems: ChatHistoryItem[] = [];
          for (const headId of [
            homeHeadId,
            ...memos.map((memo) => memo.chatHistoryHeadID),
          ]) {
            let chatHistoryItem = headId && chatHistoryItemById.get(headId);
            while (
              chatHistoryItem &&
              !reachableChatHistoryItemIds.has(chatHistoryItem.id)
            ) {
              reachableChatHistoryItemIds.add(chatHistoryItem.id);
              if (headId === currentHeadId) {
                currentChatHistoryItems.unshift(chatHistoryItem);
              }
              chatHistoryItem =
                chatHistoryItem.parent_id &&
                chatHistoryItemById.get(chatHistoryItem.parent_id);
            }
          }

          setChatHistory(
            [...chatHistoryItemById.values()].filter((chatHistoryItem) =>
              reachableChatHistoryItemIds.has(chatHistoryItem.id),
            ),
          );
          return {
            headId: currentHeadId,
            messages: currentChatHistoryItems.map(formatAdapter.decode),
          };
        },
        append: async (chatHistoryItem) => {
          const id = formatAdapter.getId(chatHistoryItem.message);

          setChatHistory([
            ...getChatHistory(),
            {
              id,
              parent_id: chatHistoryItem.parentId,
              format: formatAdapter.format,
              content: formatAdapter.encode(chatHistoryItem),
            },
          ]);

          if (!memo) {
            localStorage.setItem("homeChatHistoryHeadID", id);
          } else {
            dispatchMemos((prevMemos) =>
              prevMemos.map((prevMemo) => {
                if (prevMemo.id !== memo.id) {
                  return prevMemo;
                }

                return { ...prevMemo, chatHistoryHeadID: id };
              }),
            );
          }
        },
      };
    },
  };

  const transport = new AssistantChatTransport({
    api: "https://ai-chat-788918986145.asia-northeast1.run.app/",
    body: async () => {
      // HTTPリクエストのたびに新しいreCAPTCHA tokenを取得する必要あり
      await new Promise<void>((resolve) =>
        grecaptcha.enterprise.ready(resolve),
      );
      const recaptchaToken = await grecaptcha.enterprise.execute(
        "6LeYs_YrAAAAAEUU58gmxMlJR0y9_qYB7YQ0FyIF",
        { action: "GET_CLIENT_SECRET" },
      );

      return { recaptchaToken };
    },
  });

  const runtime = useRemoteThreadListRuntime({
    runtimeHook: () =>
      useChatRuntime({
        adapters: { history },
        transport,
        sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithToolCalls,
        onError: (error) => {
          console.error("Chat request failed", error);
        },
      }),
    adapter: new SingleThreadListAdapter(),
    threadId: memo?.id ?? "home",
  });

  return (
    <AssistantRuntimeProvider aui={aui} runtime={runtime}>
      <Card>
        <ThreadPrimitive.Root>
          <ThreadPrimitive.Viewport
            autoScroll
            className="relative max-h-[560px] overflow-y-auto overscroll-contain"
          >
            <CardContent>
              <div className="[&:not(:empty)]:mb-3">
                <ThreadPrimitive.Suggestions>
                  {() => (
                    <SuggestionPrimitive.Trigger
                      send
                      className="mb-1 w-full rounded-md bg-[#00857E]/10 px-2.5 py-1.5 text-left text-sm text-[#006B66] shadow-xs hover:bg-[#00857E]/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00857E]"
                    >
                      <SuggestionPrimitive.Title />
                    </SuggestionPrimitive.Trigger>
                  )}
                </ThreadPrimitive.Suggestions>
              </div>

              <ThreadPrimitive.Messages>
                {({ message }) =>
                  message.composer.isEditing ? (
                    <MessagePrimitive.Root>
                      <ComposerPrimitive.Root className="flex w-full items-end gap-2 rounded-xl border border-zinc-950/10 bg-white p-2 shadow-sm focus-within:ring-2 focus-within:ring-[#00857E]">
                        <ComposerPrimitive.Input
                          autoFocus
                          className="min-h-10 min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-sm/6 outline-none placeholder:text-zinc-500"
                        />

                        <div className="flex shrink-0 flex-col gap-2">
                          <ComposerPrimitive.Cancel className="rounded-full p-2 text-zinc-500 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00857E]">
                            <XMarkIcon className="size-5" />
                            <span className="sr-only">キャンセル</span>
                          </ComposerPrimitive.Cancel>
                          <ComposerPrimitive.Send className="rounded-full bg-[#00857E] p-2 text-white shadow-sm hover:bg-[#006B66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00857E] disabled:opacity-50">
                            <PaperAirplaneIcon className="size-5" />
                            <span className="sr-only">送信</span>
                          </ComposerPrimitive.Send>
                        </div>
                      </ComposerPrimitive.Root>
                    </MessagePrimitive.Root>
                  ) : (
                    <MessagePrimitive.Root
                      className={
                        {
                          system: "",
                          user: "rounded-lg bg-zinc-100 p-3",
                          assistant: "py-2 text-sm/6 text-zinc-700",
                        }[message.role]
                      }
                    >
                      <div
                        role={
                          {
                            system: undefined,
                            user: undefined,
                            assistant: message.isLast ? "status" : undefined,
                          }[message.role]
                        }
                        aria-busy={
                          {
                            complete: false,
                            running: true,
                            "requires-action": false,
                            incomplete: false,
                            undefined: false,
                          }[message.status?.type ?? "undefined"]
                        }
                      >
                        <MessagePrimitive.Parts>
                          {({ part }) =>
                            ({
                              text: (
                                <MarkdownTextPrimitive
                                  remarkPlugins={[remarkGfm]}
                                  defer
                                  className="prose prose-sm prose-zinc max-w-none prose-li:pl-0 prose-ol:pl-4 prose-ul:pl-4"
                                />
                              ),
                              audio: null,
                              data: null,
                              file: null,
                              "generative-ui": null,
                              image: null,
                              reasoning: null,
                              source: null,
                              "tool-call": null,
                            })[part.type]
                          }
                        </MessagePrimitive.Parts>
                      </div>

                      <ActionBarPrimitive.Root className="mt-1 flex justify-end">
                        {{
                          system: false,
                          user: true,
                          assistant: false,
                        }[message.role] && (
                          <ActionBarPrimitive.Edit className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00857E]">
                            <PencilSquareIcon className="size-4" />
                            <span className="sr-only">編集</span>
                          </ActionBarPrimitive.Edit>
                        )}
                      </ActionBarPrimitive.Root>
                    </MessagePrimitive.Root>
                  )
                }
              </ThreadPrimitive.Messages>

              <div role="status" className="px-1 py-2 text-sm text-zinc-500">
                <AuiIf condition={(state) => state.thread.isRunning}>
                  校正さんが回答しています…
                </AuiIf>
              </div>
            </CardContent>

            <CardActions className="sticky bottom-0 bg-white/95 backdrop-blur">
              <ThreadPrimitive.ViewportFooter className="w-full">
                <ComposerPrimitive.Root className="flex w-full items-end gap-2 rounded-xl border border-zinc-950/10 bg-white p-2 shadow-sm focus-within:ring-2 focus-within:ring-[#00857E]">
                  <ComposerPrimitive.Input
                    placeholder="校正さんに相談する"
                    className="min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm/6 outline-none placeholder:text-zinc-500"
                  />
                  <ComposerPrimitive.Send className="rounded-full bg-[#00857E] p-2 text-white shadow-sm hover:bg-[#006B66] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00857E] disabled:opacity-50">
                    <PaperAirplaneIcon className="size-5" />
                    <span className="sr-only">送信</span>
                  </ComposerPrimitive.Send>
                </ComposerPrimitive.Root>
              </ThreadPrimitive.ViewportFooter>
            </CardActions>
          </ThreadPrimitive.Viewport>
        </ThreadPrimitive.Root>
      </Card>
    </AssistantRuntimeProvider>
  );
};
