import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

type RevisionModule = typeof import("@/lib/workspace-revision");

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { resolveWorkspaceWrite } = (await jiti.import(
  "@/lib/workspace-revision.ts",
)) as RevisionModule;

test("首次写入把版本号从 0 提到 1", () => {
  assert.deepEqual(resolveWorkspaceWrite(0, 0), {
    status: "saved",
    revision: 1,
  });
});

test("带最新版本号的写入继续递增", () => {
  assert.deepEqual(resolveWorkspaceWrite(7, 7), {
    status: "saved",
    revision: 8,
  });
});

test("旧标签页用过期版本号写入会被拒绝，不覆盖新进度（P0-1 并发）", () => {
  assert.deepEqual(resolveWorkspaceWrite(9, 4), {
    status: "conflict",
    revision: 9,
  });
});

test("未带版本号的旧客户端按无条件写入，但版本号仍递增", () => {
  assert.deepEqual(resolveWorkspaceWrite(3), {
    status: "saved",
    revision: 4,
  });
  assert.deepEqual(resolveWorkspaceWrite(3, null), {
    status: "saved",
    revision: 4,
  });
});

test("非法版本号按未携带处理，不因为脏数据卡住保存", () => {
  assert.deepEqual(resolveWorkspaceWrite(2, -1), {
    status: "saved",
    revision: 3,
  });
  assert.deepEqual(resolveWorkspaceWrite(2, 1.5), {
    status: "saved",
    revision: 3,
  });
});
