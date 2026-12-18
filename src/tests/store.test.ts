import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../state/db", () => ({
  idbGet: vi.fn(async () => null),
  idbSet: vi.fn(async () => true)
}));

import { idbGet, idbSet } from "../state/db";
import { useGame } from "../state/store";
import { isRecoverySave, toSave } from "../engine/persistence/save";

const get = idbGet as unknown as ReturnType<typeof vi.fn>;
const set = idbSet as unknown as ReturnType<typeof vi.fn>;

describe("autosave recovery", () => {
  beforeEach(() => { get.mockReset(); set.mockReset(); get.mockResolvedValue(null); set.mockResolvedValue(true); useGame.setState({ recoverySave: false }); });
  it("keeps a non-defeated autosave and hides recovery when the only save is a defeat", async () => {
    const turn = useGame.getState().game.turn;
    expect(useGame.getState().dispatch({ type: "endTurn" })).toBe(true);
    await vi.waitFor(() => expect(useGame.getState().recoverySave).toBe(true));
    const saved = set.mock.calls[0][1] as { state: { turn: number; defeated: boolean } };
    expect(saved.state.defeated).toBe(false);
    expect(saved.state.turn).toBe(turn + 1);
    expect(useGame.getState().recoverySave).toBe(true);
    set.mockClear();
    const lost = structuredClone(useGame.getState().game); lost.defeated = true;
    get.mockResolvedValue(toSave(structuredClone(useGame.getState().game), "t"));
    await useGame.getState().save("autosave", lost);
    expect(set).not.toHaveBeenCalled();
    expect(useGame.getState().recoverySave).toBe(true);
    expect(isRecoverySave(toSave(lost, "t"))).toBe(false);
    get.mockResolvedValue(toSave(lost, "t"));
    await useGame.getState().save("autosave", lost);
    expect(set).not.toHaveBeenCalled();
    expect(useGame.getState().recoverySave).toBe(false);
    get.mockResolvedValue(null);
    await useGame.getState().save("autosave", lost);
    expect(useGame.getState().recoverySave).toBe(false);
  });
});
