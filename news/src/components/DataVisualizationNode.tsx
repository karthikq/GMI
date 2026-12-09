"use client";

import { useState } from "react";
import { Node, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import DataVisualizationRenderer from "@/components/DataVisualizationRenderer";
import VizConfigModal from "@/components/VizConfigModal";
import {
  decodeVizConfig,
  defaultVizConfig,
  encodeVizConfig,
  sanitizeVizConfig,
  vizFallbackText,
  type VizConfig,
} from "@/lib/dataviz";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    dataVisualization: {
      /** Insert an editorial data visualization block at the selection. */
      insertDataVisualization: (config: VizConfig) => ReturnType;
    };
  }
}

const deepClone = (config: VizConfig): VizConfig =>
  JSON.parse(JSON.stringify(config)) as VizConfig;

/* Node view: the real chart renders in place; selecting the block reveals an
   overlay bar with edit / duplicate / move / delete — same pattern as the
   figure tools. The modal is opened locally so editing a stored
   configuration doesn't need editor-level state. */
function DatavizView({
  node,
  editor,
  selected,
  getPos,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const [editing, setEditing] = useState(false);
  const config = sanitizeVizConfig(node.attrs.config);

  const sibling = (dir: -1 | 1) => {
    try {
      const pos = getPos();
      if (typeof pos !== "number") return null;
      const $pos = editor.state.doc.resolve(pos);
      return dir === -1 ? $pos.nodeBefore : $pos.nodeAfter;
    } catch {
      return null;
    }
  };

  const move = (dir: -1 | 1) => {
    try {
      editor
        .chain()
        .focus()
        .command(({ tr, state }) => {
          const pos = getPos();
          if (typeof pos !== "number") return false;
          const $pos = state.doc.resolve(pos);
          const other = dir === -1 ? $pos.nodeBefore : $pos.nodeAfter;
          const current = state.doc.nodeAt(pos);
          if (!other || !current) return false;
          tr.delete(pos, pos + current.nodeSize);
          tr.insert(dir === -1 ? pos - other.nodeSize : pos + other.nodeSize, current);
          return true;
        })
        .run();
    } catch {
      // Position went stale mid-transaction — nothing to move.
    }
  };

  const duplicate = () => {
    const pos = getPos();
    if (typeof pos !== "number" || !config) return;
    editor
      .chain()
      .focus()
      .insertContentAt(pos + node.nodeSize, {
        type: "dataVisualization",
        attrs: { config: deepClone(config) },
      })
      .run();
  };

  return (
    <NodeViewWrapper className="dataviz-node" data-selected={selected || undefined}>
      <div className="dataviz-node-body" contentEditable={false}>
        {config ? (
          <DataVisualizationRenderer config={config} />
        ) : (
          <figure className="dataviz dataviz-broken">
            <p className="dataviz-empty">
              This visualization couldn’t be read — delete it and insert a fresh one.
            </p>
          </figure>
        )}
        {selected && (
          <div className="viztools" onMouseDown={(event) => event.preventDefault()}>
            <button type="button" className="viztool" title="Edit visualization" aria-label="Edit visualization" onClick={() => setEditing(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
              </svg>
            </button>
            <button type="button" className="viztool" title="Duplicate" aria-label="Duplicate visualization" onClick={duplicate}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="9" y="9" width="12" height="12" rx="2" />
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
              </svg>
            </button>
            <button type="button" className="viztool" title="Move up" aria-label="Move visualization up" disabled={!sibling(-1)} onClick={() => move(-1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m18 15-6-6-6 6" />
              </svg>
            </button>
            <button type="button" className="viztool" title="Move down" aria-label="Move visualization down" disabled={!sibling(1)} onClick={() => move(1)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            <button type="button" className="viztool is-danger" title="Delete visualization" aria-label="Delete visualization" onClick={deleteNode}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18" />
                <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
              </svg>
            </button>
          </div>
        )}
      </div>
      {editing && config && (
        <VizConfigModal
          initial={config}
          heading="Edit data visualization"
          onClose={() => setEditing(false)}
          onSave={(next) => {
            updateAttributes({ config: next });
            setEditing(false);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

// Block-level atomic node. The full configuration rides inside the node's
// `config` attribute — serialized to base64 in data-viz-config for the HTML
// storage format, and parsed straight back on load.
export const DataVisualization = Node.create({
  name: "dataVisualization",
  group: "block",
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      config: {
        default: null,
        rendered: false,
        parseHTML: (el) => decodeVizConfig(el.getAttribute("data-viz-config") ?? ""),
      },
    };
  },

  addCommands() {
    return {
      insertDataVisualization:
        (config) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { config } }),
    };
  },

  parseHTML() {
    return [{ tag: "figure[data-dataviz]" }];
  },

  renderHTML({ node }) {
    const config = sanitizeVizConfig(node.attrs.config);
    return [
      "figure",
      {
        class: "dataviz",
        "data-dataviz": "",
        "data-viz-type": config?.type ?? "unknown",
        "data-viz-config": config ? encodeVizConfig(config) : "",
      },
      [
        "figcaption",
        { class: "dataviz-fallback" },
        vizFallbackText(config ?? defaultVizConfig("comparison")),
      ],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(DatavizView);
  },
});

export default DataVisualization;
