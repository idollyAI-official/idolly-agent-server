import json
import subprocess
import sys
import time
from dataclasses import dataclass
from typing import Any


RUNNER_PROGRAM = r"""
import contextlib
import inspect
import io
import json
import sys
import traceback

payload = json.loads(sys.stdin.read())
code = payload["code"]
input_data = payload.get("input", {})
context_data = payload.get("context", {})
stdout_buffer = io.StringIO()

try:
    namespace = {"__name__": "__acp_handler__"}
    with contextlib.redirect_stdout(stdout_buffer):
        exec(code, namespace)
        fn = namespace.get("run")
        if not callable(fn):
            raise RuntimeError("Handler must define callable run(input: dict, context: dict)")
        signature = inspect.signature(fn)
        if len(signature.parameters) == 1:
            return_value = fn(input_data)
        else:
            return_value = fn(input_data, context_data)
    print(json.dumps({
        "ok": True,
        "stdout": stdout_buffer.getvalue(),
        "return_value": return_value,
        "error": None,
    }, default=str))
except Exception:
    print(json.dumps({
        "ok": False,
        "stdout": stdout_buffer.getvalue(),
        "return_value": None,
        "error": traceback.format_exc(),
    }, default=str))
"""


@dataclass
class AcpHandlerRunResult:
    stdout: str
    stderr: str
    return_value: Any
    duration_ms: int
    error: str | None = None
    timed_out: bool = False


class AcpHandlerRunner:
    def __init__(
        self,
        *,
        python_executable: str | None = None,
        output_limit: int = 12000,
    ):
        self.python_executable = python_executable or sys.executable
        self.output_limit = output_limit

    def run(
        self,
        *,
        code: str,
        input_data: dict[str, Any],
        context_data: dict[str, Any],
        timeout_ms: int,
    ) -> AcpHandlerRunResult:
        started_at = time.monotonic()
        payload = json.dumps(
            {
                "code": code,
                "input": input_data,
                "context": context_data,
            },
            default=str,
        )

        try:
            completed = subprocess.run(
                [self.python_executable, "-c", RUNNER_PROGRAM],
                input=payload,
                text=True,
                capture_output=True,
                timeout=max(0.1, timeout_ms / 1000),
                check=False,
            )
            duration_ms = int((time.monotonic() - started_at) * 1000)
        except subprocess.TimeoutExpired as exc:
            duration_ms = int((time.monotonic() - started_at) * 1000)
            return AcpHandlerRunResult(
                stdout=self._truncate(exc.stdout or ""),
                stderr=self._truncate(exc.stderr or ""),
                return_value=None,
                duration_ms=duration_ms,
                error=f"Execution timed out after {timeout_ms}ms",
                timed_out=True,
            )

        raw_stdout = completed.stdout.strip()
        try:
            envelope = json.loads(raw_stdout.splitlines()[-1] if raw_stdout else "{}")
        except json.JSONDecodeError:
            envelope = {
                "stdout": raw_stdout,
                "return_value": None,
                "error": "Runner returned invalid JSON envelope",
            }

        return AcpHandlerRunResult(
            stdout=self._truncate(str(envelope.get("stdout") or "")),
            stderr=self._truncate(completed.stderr or ""),
            return_value=envelope.get("return_value"),
            duration_ms=duration_ms,
            error=envelope.get("error"),
            timed_out=False,
        )

    def _truncate(self, value: str) -> str:
        if len(value) <= self.output_limit:
            return value
        return value[: self.output_limit] + "\n...[truncated]"
