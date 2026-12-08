import type {
  ToolCallMessagePartProps,
  ToolDefinition,
} from "@assistant-ui/react";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Paper from "@mui/material/Paper";
import React, { useEffect, useState } from "react";
import type { ChangeEventHandler } from "react";
import { z } from "zod";

const parameters = z.object({});
type ReadAloudParameters = z.infer<typeof parameters>;
type ReadAloudResult = { text: string };

export const read_aloud: ToolDefinition<ReadAloudParameters, ReadAloudResult> =
  {
    type: "human",
    description:
      "文章の読み上げを文字起こしする入力UIを表示する。開始・完了ボタンまたはテキストファイル選択で、ユーザーが入力した文字起こしを返す。",
    parameters,
    render: ({ status, isError, addResult }) => {
      if (isError) {
        return null;
      }

      return {
        complete: null,
        incomplete: null,
        "requires-action": <ReadAloud addResult={addResult} />,
        running: null,
      }[status.type];
    },
  };

const ReadAloud = ({
  addResult,
}: Pick<
  ToolCallMessagePartProps<ReadAloudParameters, ReadAloudResult>,
  "addResult"
>) => {
  const [listening, setListening] = useState(false);
  const [recognition, setRecognition] = useState<SpeechRecognition | null>(
    null,
  );
  const [text, setText] = useState("");

  useEffect(() => {
    return () => {
      if (recognition) {
        recognition.onresult = null;
        recognition.onend = null;
        recognition.onerror = null;
        recognition.abort();
      }
    };
  }, [recognition]);

  const handleStart = () => {
    const Recognition: typeof SpeechRecognition | undefined =
      window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition) {
      alert(
        "このブラウザでは音声認識を使えません。文字起こしのテキストファイルを選択してください。",
      );
      return;
    }

    const previousText = text;
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.onresult = (event) => {
      setText(
        previousText +
          Array.from(event.results, (result) => result[0].transcript).join(""),
      );
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = (event) => {
      setListening(false);
      alert(`音声認識に失敗しました: ${event.error}`);
    };
    setRecognition(recognition);

    try {
      recognition.start();
      setListening(true);
    } catch (exception) {
      alert(`音声認識を開始できませんでした: ${String(exception)}`);
    }
  };

  const handleComplete = () => {
    if (listening) recognition?.stop();
    if (!text.trim()) {
      alert(
        "文字起こしがありません。読み上げるか、テキストファイルを選択してください。",
      );
      return;
    }
    addResult({ text });
  };

  const handleFileChange: ChangeEventHandler<HTMLInputElement> = async (
    event,
  ) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";

    try {
      const fileText = await file.text();
      if (!fileText.trim()) {
        alert("選択したファイルに文字起こしがありません。");
        return;
      }
      if (listening) recognition?.stop();
      addResult({ text: fileText });
    } catch (exception) {
      alert(`テキストファイルを読み込めませんでした: ${String(exception)}`);
    }
  };

  return (
    <Paper
      role="region"
      aria-label="読み上げの文字起こし"
      elevation={6}
      sx={{
        position: "fixed",
        bottom: 0,
        left: 0,
        right: 0,
        zIndex: (theme) => theme.zIndex.appBar,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexWrap: "wrap",
        p: 1,
        pb: "max(8px, env(safe-area-inset-bottom))",
      }}
    >
      <Box role="group" aria-label="読み上げ" sx={{ display: "flex", gap: 1 }}>
        <Button onClick={handleStart} disabled={listening}>
          🎙️ 開始
        </Button>
        <Button onClick={handleComplete}>✅️ 完了</Button>
      </Box>
      <Box role="group" aria-label="ファイル入力" sx={{ ml: 3 }}>
        <Button component="label">
          📂 ファイル選択
          <input
            type="file"
            accept="text/plain"
            hidden
            onChange={handleFileChange}
          />
        </Button>
      </Box>
    </Paper>
  );
};
