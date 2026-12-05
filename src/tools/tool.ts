import { create } from 'zustand';

/** A map tool that takes over clicks on the map. While one is active, clicks don't select objects. */
export type Tool = 'measure';

export const useTool = create<{ tool: Tool | null; setTool: (t: Tool | null) => void }>((set) => ({
  tool: null,
  setTool: (tool) => set({ tool }),
}));

export const toolActive = () => useTool.getState().tool !== null;
