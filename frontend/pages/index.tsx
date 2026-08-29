import { useEffect, useState, useCallback, useRef } from "react";

const STREAM_URL = "http://localhost:8000/stream";

function ErrorMessage({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div>
      <p>Error: {error}</p>
      <button onClick={onRetry}>Retry</button>
    </div>
  );
}

function LoadingMessage() {
  return <p>Loading stream data...</p>;
}

function ReceivedData({ dataChunks }: { dataChunks: { timestamp: string; log: string }[] }) {
  return (
    <pre>
      {dataChunks.map(({ timestamp, log }, index) => (
        <div key={index}>
          <span>[{timestamp}]</span> {log}
        </div>
      ))}
    </pre>
  );
}

export default function IndexPage() {
  const [dataChunks, setDataChunks] = useState<{ timestamp: string; log: string }[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchStream = useCallback(async () => {
    abortControllerRef.current?.abort();

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    setError(null);
    setDataChunks([]);

    const appendLogs = (logs: string[]) => {
      const timestamp = new Date().toLocaleTimeString();
      const entries = logs
        .filter((log) => log.length > 0)
        .map((log) => ({ timestamp, log }));

      if (entries.length > 0) {
        setDataChunks((prev) => [...prev, ...entries]);
      }
    };

    try {
      const response = await fetch(STREAM_URL, { signal: controller.signal });

      if (!response.ok) {
        throw new Error(`Failed to fetch stream. Status: ${response.status}`);
      }

      if (!response.body) {
        throw new Error("Response body is null");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let bufferedText = "";

      try {
        while (true) {
          const { value, done } = await reader.read();

          if (done) {
            bufferedText += decoder.decode();
            appendLogs(bufferedText ? [bufferedText] : []);
            break;
          }

          bufferedText += decoder.decode(value, { stream: true });

          const lines = bufferedText.split("\n");
          bufferedText = lines.pop() ?? "";
          appendLogs(lines.map((line) => line.replace(/\r$/, "")));
        }
      } finally {
        reader.releaseLock();
      }
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error("Error fetching stream:", error);
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;

        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }
  }, []);

  useEffect(() => {
    void fetchStream();

    return () => abortControllerRef.current?.abort();
  }, [fetchStream]);

  return (
    <div>
      <h1>Server Log Viewer</h1>

      {error && <ErrorMessage error={error} onRetry={() => void fetchStream()} />}

      <div>
        <h2>Logs:</h2>
        {isLoading && dataChunks.length === 0 ? (
          <LoadingMessage />
        ) : (
          <ReceivedData dataChunks={dataChunks} />
        )}
      </div>

      <div>
        <p>Total logs received: {dataChunks.length}</p>
      </div>
    </div>
  );
}
