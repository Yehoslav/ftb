declare module "editorjs-undo" {
    export interface UndoConfig {
        editor: unknown;
        config?: {
            shortcuts?: { undo?: string; redo?: string };
        };
        onUpdate?: () => void;
        maxLength?: number;
    }
    export default class Undo {
        constructor(options: UndoConfig);
        initialize(initialData: unknown): void;
        undo(): Promise<void>;
        redo(): Promise<void>;
        canUndo(): boolean;
        canRedo(): boolean;
    }
}

declare module "@editorjs/embed";

declare module "@editorjs/marker";