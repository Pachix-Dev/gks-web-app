"use client";

import Image from "next/image";
import type Konva from "konva";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Arrow, Circle, Image as KonvaImage, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";

type EditorAsset = {
  id: string;
  name: string;
  src: string;
};

type EditorAssetGroup = {
  id: string;
  label: string;
  items: EditorAsset[];
};

type ToolPanel = "backgrounds" | "draw" | "upload" | "text" | "elements";
type ToolMode = "select" | "draw";

type BaseElement = {
  id: string;
  kind: "asset" | "upload" | "text" | "arrow" | "line" | "rect" | "circle";
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
};

type ImageElement = BaseElement & {
  kind: "asset" | "upload";
  src: string;
  width: number;
  height: number;
  label: string;
};

type TextElement = BaseElement & {
  kind: "text";
  text: string;
  width: number;
  fontSize: number;
  fontFamily: string;
  fill: string;
};

type StrokeElement = BaseElement & {
  kind: "arrow" | "line";
  points: number[];
  stroke: string;
  strokeWidth: number;
  dash: number[];
  pointerAtEnding: boolean;
  tension: number;
};

type RectElement = BaseElement & {
  kind: "rect";
  width: number;
  height: number;
  stroke: string;
  strokeWidth: number;
  fill: string;
  dash: number[];
  opacity: number;
  cornerRadius: number;
};

type CircleElement = BaseElement & {
  kind: "circle";
  radius: number;
  stroke: string;
  strokeWidth: number;
  fill: string;
  dash: number[];
  opacity: number;
};

type EditorElement = ImageElement | TextElement | StrokeElement | RectElement | CircleElement;

type DrawStroke = {
  id: string;
  points: number[];
  stroke: string;
  strokeWidth: number;
};

type TacticalEditorClientProps = {
  backgrounds: EditorAsset[];
  shapeGroups: EditorAssetGroup[];
};

const TOOL_PANELS: Array<{ id: ToolPanel; label: string }> = [
  { id: "backgrounds", label: "Background" },
  { id: "draw", label: "Dibujar" },
  { id: "upload", label: "Upload" },
  { id: "text", label: "Text" },
  { id: "elements", label: "Elements" },
];

const FONT_OPTIONS = ["Arial", "Verdana", "Trebuchet MS", "Georgia", "Impact"];

const CATEGORY_HINTS: Record<string, string> = {
  goalkeepers: "Porteros y acciones base",
  balones: "Balones para referencias de disparo",
  conos: "Conos y marcadores",
  vallas: "Vallas para desplazamientos",
  picas: "Picas y referencias verticales",
  aros: "Aros de coordinacion",
  escaleras: "Escaleras de agilidad",
  reboteador: "Superficies de rebote",
  cajas: "Cajas y bloques",
  bossu: "Elementos propioceptivos",
  lona: "Lonas y zonas objetivo",
  muñeco: "Muñecos de oposicion",
};

function createId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function isTextElement(element: EditorElement | null): element is TextElement {
  return element?.kind === "text";
}

function isStrokeElement(element: EditorElement | null): element is StrokeElement {
  return element?.kind === "arrow" || element?.kind === "line";
}

function isFillElement(element: EditorElement | null): element is RectElement | CircleElement {
  return element?.kind === "rect" || element?.kind === "circle";
}

function getAssetDefaultSize(groupId: string) {
  switch (groupId) {
    case "goalkeepers":
      return { width: 72, height: 102 };
    case "balones":
      return { width: 34, height: 34 };
    case "conos":
    case "aros":
      return { width: 46, height: 46 };
    case "escaleras":
    case "vallas":
    case "reboteador":
    case "lona":
      return { width: 96, height: 48 };
    default:
      return { width: 64, height: 64 };
  }
}

function useCanvasImage(src: string) {
  const [image, setImage] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const nextImage = new window.Image();

    nextImage.onload = () => {
      if (!cancelled) {
        setImage(nextImage);
      }
    };

    nextImage.onerror = () => {
      if (!cancelled) {
        setImage(null);
      }
    };

    nextImage.src = src;

    return () => {
      cancelled = true;
    };
  }, [src]);

  return image;
}

type CanvasImageShapeProps = {
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  draggable?: boolean;
  opacity?: number;
  listening?: boolean;
  name?: string;
  onClick?: () => void;
  onTap?: () => void;
  onDragEnd?: (event: Konva.KonvaEventObject<DragEvent>) => void;
  onTransformEnd?: (event: Konva.KonvaEventObject<Event>) => void;
  shapeRef?: (node: Konva.Image | null) => void;
};

function CanvasImageShape({
  src,
  shapeRef,
  ...props
}: CanvasImageShapeProps) {
  const image = useCanvasImage(src);

  if (!image) {
    return null;
  }

  return <KonvaImage ref={shapeRef} image={image} {...props} />;
}

export function TacticalEditorClient({ backgrounds, shapeGroups }: TacticalEditorClientProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const nodeRefs = useRef<Record<string, Konva.Node | null>>({});

  const [activePanel, setActivePanel] = useState<ToolPanel>("backgrounds");
  const [toolMode, setToolMode] = useState<ToolMode>("select");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [backgroundSrc, setBackgroundSrc] = useState<string>(backgrounds[0]?.src ?? "");
  const [elements, setElements] = useState<EditorElement[]>([]);
  const [drawings, setDrawings] = useState<DrawStroke[]>([]);
  const [drawColor, setDrawColor] = useState("#f97316");
  const [drawSize, setDrawSize] = useState(5);
  const [textDraft, setTextDraft] = useState("Bloqueo frontal");
  const [fontFamily, setFontFamily] = useState(FONT_OPTIONS[0]);
  const [fontSize, setFontSize] = useState(26);
  const [fontColor, setFontColor] = useState("#ffffff");
  const [assetSearch, setAssetSearch] = useState("");
  const [stageSize, setStageSize] = useState({ width: 960, height: 600 });
  const [isDrawing, setIsDrawing] = useState(false);

  const deferredAssetSearch = useDeferredValue(assetSearch.trim().toLowerCase());

  const selectedElement = useMemo(() => {
    return elements.find((element) => element.id === selectedId) ?? null;
  }, [elements, selectedId]);

  const filteredShapeGroups = useMemo(() => {
    if (!deferredAssetSearch) {
      return shapeGroups;
    }

    return shapeGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => item.name.toLowerCase().includes(deferredAssetSearch)),
      }))
      .filter((group) => group.items.length > 0);
  }, [deferredAssetSearch, shapeGroups]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    const updateSize = () => {
      const nextWidth = Math.max(320, element.clientWidth);
      const nextHeight = Math.max(420, Math.round(nextWidth * 0.62));
      setStageSize({ width: nextWidth, height: nextHeight });
    };

    updateSize();

    const observer = new ResizeObserver(() => updateSize());
    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const transformer = transformerRef.current;

    if (!transformer) {
      return;
    }

    if (!selectedId) {
      transformer.nodes([]);
      transformer.getLayer()?.batchDraw();
      return;
    }

    const node = nodeRefs.current[selectedId];
    transformer.nodes(node ? [node] : []);
    transformer.getLayer()?.batchDraw();
  }, [selectedId, elements]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return;
      }

      if ((event.key === "Delete" || event.key === "Backspace") && selectedId) {
        event.preventDefault();
        setElements((current) => current.filter((element) => element.id !== selectedId));
        setSelectedId(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedId]);

  const updateElement = (id: string, updater: (element: EditorElement) => EditorElement) => {
    setElements((current) => current.map((element) => (element.id === id ? updater(element) : element)));
  };

  const addAssetElement = (groupId: string, asset: EditorAsset) => {
    const size = getAssetDefaultSize(groupId);

    setElements((current) => [
      ...current,
      {
        id: createId("asset"),
        kind: "asset",
        x: stageSize.width / 2 - size.width / 2,
        y: stageSize.height / 2 - size.height / 2,
        width: size.width,
        height: size.height,
        src: asset.src,
        label: asset.name,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ]);
  };

  const addUploadElement = (src: string, label: string) => {
    setElements((current) => [
      ...current,
      {
        id: createId("upload"),
        kind: "upload",
        x: stageSize.width / 2 - 80,
        y: stageSize.height / 2 - 80,
        width: 160,
        height: 160,
        src,
        label,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ]);
  };

  const addTextElement = () => {
    const value = textDraft.trim() || "Nuevo texto";
    const nextId = createId("text");

    setElements((current) => [
      ...current,
      {
        id: nextId,
        kind: "text",
        x: stageSize.width / 2 - 120,
        y: stageSize.height / 2 - 24,
        text: value,
        width: 240,
        fontSize,
        fontFamily,
        fill: fontColor,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ]);

    setSelectedId(nextId);
  };

  const addArrowElement = (variant: "solid" | "dashed" | "curve") => {
    const basePoints = variant === "curve" ? [0, 0, 72, -52, 150, 28, 220, -12] : [0, 0, 220, 0];

    setElements((current) => [
      ...current,
      {
        id: createId("arrow"),
        kind: "arrow",
        x: stageSize.width / 2 - 110,
        y: stageSize.height / 2,
        points: basePoints,
        stroke: variant === "dashed" ? "#f97316" : "#0f172a",
        strokeWidth: variant === "curve" ? 5 : 4,
        dash: variant === "dashed" ? [14, 10] : [],
        pointerAtEnding: true,
        tension: variant === "curve" ? 0.45 : 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ]);
  };

  const addLineElement = () => {
    setElements((current) => [
      ...current,
      {
        id: createId("line"),
        kind: "line",
        x: stageSize.width / 2 - 120,
        y: stageSize.height / 2,
        points: [0, 0, 240, 0],
        stroke: "#2563eb",
        strokeWidth: 4,
        dash: [10, 8],
        pointerAtEnding: false,
        tension: 0,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ]);
  };

  const addRectElement = () => {
    setElements((current) => [
      ...current,
      {
        id: createId("rect"),
        kind: "rect",
        x: stageSize.width / 2 - 90,
        y: stageSize.height / 2 - 55,
        width: 180,
        height: 110,
        stroke: "#22c55e",
        strokeWidth: 4,
        fill: "#22c55e",
        dash: [10, 6],
        opacity: 0.2,
        cornerRadius: 18,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ]);
  };

  const addCircleElement = () => {
    setElements((current) => [
      ...current,
      {
        id: createId("circle"),
        kind: "circle",
        x: stageSize.width / 2,
        y: stageSize.height / 2,
        radius: 72,
        stroke: "#dc2626",
        strokeWidth: 4,
        fill: "#dc2626",
        dash: [],
        opacity: 0.2,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
      },
    ]);
  };

  const handleStageMouseDown = () => {
    if (toolMode !== "draw") {
      return;
    }

    const stage = stageRef.current;
    const point = stage?.getPointerPosition();
    if (!point) return;

    setIsDrawing(true);
    setSelectedId(null);
    setDrawings((current) => [
      ...current,
      {
        id: createId("stroke"),
        points: [point.x, point.y],
        stroke: drawColor,
        strokeWidth: drawSize,
      },
    ]);
  };

  const handleStageMouseMove = () => {
    if (!isDrawing || toolMode !== "draw") {
      return;
    }

    const stage = stageRef.current;
    const point = stage?.getPointerPosition();
    if (!point) return;

    setDrawings((current) => {
      const next = [...current];
      const lastStroke = next.at(-1);

      if (!lastStroke) {
        return current;
      }

      next[next.length - 1] = {
        ...lastStroke,
        points: [...lastStroke.points, point.x, point.y],
      };

      return next;
    });
  };

  const handleStageMouseUp = () => {
    if (toolMode === "draw") {
      setIsDrawing(false);
    }
  };

  const handleStageClick = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (toolMode === "draw") {
      return;
    }

    const target = event.target;
    const isBackground = target.name() === "editor-background";
    const isStage = target === target.getStage();

    if (isBackground || isStage) {
      setSelectedId(null);
    }
  };

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";

    bytes.forEach((byte) => {
      binary += String.fromCharCode(byte);
    });

    addUploadElement(`data:${file.type};base64,${btoa(binary)}`, file.name);
    event.target.value = "";
    setActivePanel("upload");
  };

  const exportAsPng = () => {
    const uri = stageRef.current?.toDataURL({ pixelRatio: 2 });
    if (!uri) return;

    const link = document.createElement("a");
    link.download = `tactical-editor-${Date.now()}.png`;
    link.href = uri;
    link.click();
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setElements((current) => current.filter((element) => element.id !== selectedId));
    setSelectedId(null);
  };

  const clearBoard = () => {
    setElements([]);
    setDrawings([]);
    setSelectedId(null);
  };

  const renderElement = (element: EditorElement) => {
    const commonProps = {
      x: element.x,
      y: element.y,
      rotation: element.rotation,
      scaleX: element.scaleX,
      scaleY: element.scaleY,
      draggable: toolMode === "select",
      onClick: () => setSelectedId(element.id),
      onTap: () => setSelectedId(element.id),
      onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => {
        const node = event.target;
        updateElement(element.id, (current) => ({ ...current, x: node.x(), y: node.y() }));
      },
      onTransformEnd: (event: Konva.KonvaEventObject<Event>) => {
        const node = event.target;
        updateElement(element.id, (current) => ({
          ...current,
          x: node.x(),
          y: node.y(),
          rotation: node.rotation(),
          scaleX: node.scaleX(),
          scaleY: node.scaleY(),
        }));
      },
    };

    if (element.kind === "asset" || element.kind === "upload") {
      return (
        <CanvasImageShape
          key={element.id}
          shapeRef={(node) => {
            nodeRefs.current[element.id] = node;
          }}
          src={element.src}
          width={element.width}
          height={element.height}
          {...commonProps}
        />
      );
    }

    if (element.kind === "text") {
      return (
        <Text
          key={element.id}
          ref={(node) => {
            nodeRefs.current[element.id] = node;
          }}
          text={element.text}
          width={element.width}
          fontSize={element.fontSize}
          fontFamily={element.fontFamily}
          fill={element.fill}
          padding={8}
          {...commonProps}
        />
      );
    }

    if (element.kind === "arrow") {
      return (
        <Arrow
          key={element.id}
          ref={(node) => {
            nodeRefs.current[element.id] = node;
          }}
          points={element.points}
          stroke={element.stroke}
          fill={element.stroke}
          strokeWidth={element.strokeWidth}
          dash={element.dash}
          pointerLength={14}
          pointerWidth={14}
          tension={element.tension}
          {...commonProps}
        />
      );
    }

    if (element.kind === "line") {
      return (
        <Line
          key={element.id}
          ref={(node) => {
            nodeRefs.current[element.id] = node;
          }}
          points={element.points}
          stroke={element.stroke}
          strokeWidth={element.strokeWidth}
          dash={element.dash}
          tension={element.tension}
          lineCap="round"
          lineJoin="round"
          {...commonProps}
        />
      );
    }

    if (element.kind === "rect") {
      return (
        <Rect
          key={element.id}
          ref={(node) => {
            nodeRefs.current[element.id] = node;
          }}
          width={element.width}
          height={element.height}
          stroke={element.stroke}
          strokeWidth={element.strokeWidth}
          fill={element.fill}
          dash={element.dash}
          opacity={element.opacity}
          cornerRadius={element.cornerRadius}
          {...commonProps}
        />
      );
    }

    if (element.kind === "circle") {
      return (
        <Circle
          key={element.id}
          ref={(node) => {
            nodeRefs.current[element.id] = node;
          }}
          radius={element.radius}
          stroke={element.stroke}
          strokeWidth={element.strokeWidth}
          fill={element.fill}
          dash={element.dash}
          opacity={element.opacity}
          {...commonProps}
        />
      );
    }

    return null;
  };

  return (
    <section className="space-y-4">
      <header className="rounded-[28px] border border-border bg-card p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">Goalkeeper Lab</p>
            <h2 className="mt-2 text-2xl font-semibold text-card-foreground">Tactical Editor</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Construye ejercicios de porteros con fondos de cancha, dibujo libre, materiales del club, texto y elementos
              tacticos exportables a PNG.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setToolMode("select")}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                toolMode === "select" ? "bg-primary text-primary-foreground" : "border border-border bg-background text-foreground hover:bg-muted"
              }`}
            >
              Seleccionar
            </button>
            <button
              type="button"
              onClick={() => {
                setToolMode("draw");
                setActivePanel("draw");
              }}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${
                toolMode === "draw" ? "bg-primary text-primary-foreground" : "border border-border bg-background text-foreground hover:bg-muted"
              }`}
            >
              Dibujo libre
            </button>
            <button
              type="button"
              onClick={deleteSelected}
              disabled={!selectedId}
              className="rounded-full border border-border px-4 py-2 text-sm text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              Eliminar seleccionado
            </button>
            <button
              type="button"
              onClick={() => setDrawings((current) => current.slice(0, -1))}
              disabled={drawings.length === 0}
              className="rounded-full border border-border px-4 py-2 text-sm text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
            >
              Deshacer trazo
            </button>
            <button
              type="button"
              onClick={clearBoard}
              className="rounded-full border border-border px-4 py-2 text-sm text-foreground transition hover:bg-muted"
            >
              Limpiar lienzo
            </button>
            <button
              type="button"
              onClick={exportAsPng}
              className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition hover:bg-secondary hover:text-secondary-foreground"
            >
              Exportar PNG
            </button>
          </div>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <aside className="rounded-[28px] border border-border bg-card p-4 shadow-sm">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 xl:grid-cols-1">
            {TOOL_PANELS.map((panel) => {
              const active = panel.id === activePanel;

              return (
                <button
                  key={panel.id}
                  type="button"
                  onClick={() => setActivePanel(panel.id)}
                  className={`rounded-2xl px-3 py-3 text-left text-sm font-medium transition ${
                    active ? "bg-primary text-primary-foreground" : "border border-border bg-background text-foreground hover:bg-muted"
                  }`}
                >
                  {panel.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-4">
            {activePanel === "backgrounds" ? (
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-card-foreground">Fondos de cancha</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Selecciona un angulo para trabajar tareas especificas de porteros.</p>
                </div>

                <div className="grid max-h-105 gap-3 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-1">
                  {backgrounds.map((background) => {
                    const active = background.src === backgroundSrc;

                    return (
                      <button
                        key={background.id}
                        type="button"
                        onClick={() => setBackgroundSrc(background.src)}
                        className={`overflow-hidden rounded-2xl border text-left transition ${
                          active ? "border-primary shadow-[0_0_0_2px_rgba(199,247,3,0.35)]" : "border-border hover:border-foreground/20"
                        }`}
                      >
                        <div className="relative h-24 w-full bg-muted">
                          <Image src={background.src} alt={background.name} fill sizes="(max-width: 1280px) 50vw, 280px" className="object-cover" />
                        </div>
                        <div className="px-3 py-2">
                          <p className="text-sm font-medium text-card-foreground">{background.name}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {activePanel === "draw" ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-card-foreground">Dibujo libre</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Traza recorridos, coberturas o correcciones a mano sobre la escena.</p>
                </div>

                <label className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Color</span>
                  <input
                    type="color"
                    value={drawColor}
                    onChange={(event) => setDrawColor(event.target.value)}
                    className="h-11 w-full rounded-xl border border-border bg-background p-1"
                  />
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Grosor</span>
                  <input
                    type="range"
                    min={2}
                    max={14}
                    step={1}
                    value={drawSize}
                    onChange={(event) => setDrawSize(Number(event.target.value))}
                    className="accent-primary"
                  />
                  <span className="text-sm text-muted-foreground">{drawSize}px</span>
                </label>

                <button
                  type="button"
                  onClick={() => setToolMode("draw")}
                  className="w-full rounded-2xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground transition hover:bg-secondary hover:text-secondary-foreground"
                >
                  Activar modo dibujo
                </button>
              </div>
            ) : null}

            {activePanel === "upload" ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-card-foreground">Subir imagen</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Añade escudos, capturas, secuencias o referencias externas al montaje.</p>
                </div>

                <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border border-dashed border-border bg-background px-4 py-10 text-center transition hover:border-primary">
                  <span className="text-sm font-medium text-card-foreground">Seleccionar archivo</span>
                  <span className="text-xs text-muted-foreground">PNG, JPG o WEBP. Se inserta solo en el editor.</span>
                  <input type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                </label>
              </div>
            ) : null}

            {activePanel === "text" ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-card-foreground">Textos y fuentes</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Inserta consignas, numeraciones o correcciones visuales dentro del ejercicio.</p>
                </div>

                <label className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Texto</span>
                  <textarea
                    value={textDraft}
                    onChange={(event) => setTextDraft(event.target.value)}
                    rows={4}
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                  />
                </label>

                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                  <label className="flex flex-col gap-2">
                    <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Fuente</span>
                    <select
                      value={fontFamily}
                      onChange={(event) => setFontFamily(event.target.value)}
                      className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                    >
                      {FONT_OPTIONS.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-2">
                    <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Tamano</span>
                    <input
                      type="number"
                      min={12}
                      max={88}
                      value={fontSize}
                      onChange={(event) => setFontSize(Number(event.target.value) || 12)}
                      className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Color</span>
                  <input
                    type="color"
                    value={fontColor}
                    onChange={(event) => setFontColor(event.target.value)}
                    className="h-11 w-full rounded-xl border border-border bg-background p-1"
                  />
                </label>

                <button
                  type="button"
                  onClick={addTextElement}
                  className="w-full rounded-2xl bg-primary px-4 py-3 text-sm font-medium text-primary-foreground transition hover:bg-secondary hover:text-secondary-foreground"
                >
                  Insertar texto
                </button>
              </div>
            ) : null}

            {activePanel === "elements" ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-card-foreground">Elementos tacticos</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Combina lineas, zonas y materiales reales para diseñar tareas de porteros.</p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => addArrowElement("solid")}
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground transition hover:bg-muted"
                  >
                    Flecha solida
                  </button>
                  <button
                    type="button"
                    onClick={() => addArrowElement("dashed")}
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground transition hover:bg-muted"
                  >
                    Flecha punteada
                  </button>
                  <button
                    type="button"
                    onClick={() => addArrowElement("curve")}
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground transition hover:bg-muted"
                  >
                    Recorrido curvo
                  </button>
                  <button
                    type="button"
                    onClick={addLineElement}
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground transition hover:bg-muted"
                  >
                    Linea de pase
                  </button>
                  <button
                    type="button"
                    onClick={addRectElement}
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground transition hover:bg-muted"
                  >
                    Zona rectangular
                  </button>
                  <button
                    type="button"
                    onClick={addCircleElement}
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground transition hover:bg-muted"
                  >
                    Zona circular
                  </button>
                </div>

                <label className="flex flex-col gap-2">
                  <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Buscar material</span>
                  <input
                    value={assetSearch}
                    onChange={(event) => setAssetSearch(event.target.value)}
                    placeholder="Portero, cono, valla..."
                    className="rounded-2xl border border-border bg-background px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                  />
                </label>

                <div className="max-h-105 space-y-4 overflow-y-auto pr-1">
                  {filteredShapeGroups.map((group) => (
                    <section key={group.id} className="space-y-2">
                      <div>
                        <p className="text-sm font-medium text-card-foreground">{group.label}</p>
                        <p className="text-xs text-muted-foreground">{CATEGORY_HINTS[group.id] ?? "Material de apoyo para la secuencia."}</p>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        {group.items.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => addAssetElement(group.id, item)}
                            className="rounded-2xl border border-border bg-background p-2 transition hover:border-primary hover:bg-muted"
                            title={item.name}
                          >
                            <div className="relative flex h-16 items-center justify-center overflow-hidden rounded-xl bg-white/70">
                              <Image src={item.src} alt={item.name} fill sizes="96px" className="object-contain p-1" />
                            </div>
                          </button>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              </div>
            ) : null}

            {selectedElement ? (
              <div className="rounded-3xl border border-border bg-background p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Seleccion</p>
                    <h4 className="text-sm font-semibold text-card-foreground">{selectedElement.kind}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={deleteSelected}
                    className="rounded-full border border-border px-3 py-1 text-xs text-foreground transition hover:bg-muted"
                  >
                    Quitar
                  </button>
                </div>

                <div className="mt-4 grid gap-3">
                  <label className="flex flex-col gap-2">
                    <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Rotacion</span>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      value={Math.round(selectedElement.rotation)}
                      onChange={(event) => {
                        const rotation = Number(event.target.value);
                        updateElement(selectedElement.id, (current) => ({ ...current, rotation }));
                      }}
                      className="accent-primary"
                    />
                  </label>

                  {isTextElement(selectedElement) ? (
                    <>
                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Contenido</span>
                        <textarea
                          value={selectedElement.text}
                          rows={3}
                          onChange={(event) => {
                            const text = event.target.value;
                            updateElement(selectedElement.id, (current) =>
                              current.kind === "text" ? { ...current, text } : current,
                            );
                          }}
                          className="rounded-2xl border border-border bg-card px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                        />
                      </label>

                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                        <label className="flex flex-col gap-2">
                          <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Fuente</span>
                          <select
                            value={selectedElement.fontFamily}
                            onChange={(event) => {
                              const nextFont = event.target.value;
                              updateElement(selectedElement.id, (current) =>
                                current.kind === "text" ? { ...current, fontFamily: nextFont } : current,
                              );
                            }}
                            className="rounded-2xl border border-border bg-card px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                          >
                            {FONT_OPTIONS.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="flex flex-col gap-2">
                          <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Tamano</span>
                          <input
                            type="number"
                            min={12}
                            max={120}
                            value={selectedElement.fontSize}
                            onChange={(event) => {
                              const nextSize = Number(event.target.value) || 12;
                              updateElement(selectedElement.id, (current) =>
                                current.kind === "text" ? { ...current, fontSize: nextSize } : current,
                              );
                            }}
                            className="rounded-2xl border border-border bg-card px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                          />
                        </label>
                      </div>

                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Color</span>
                        <input
                          type="color"
                          value={selectedElement.fill}
                          onChange={(event) => {
                            const nextColor = event.target.value;
                            updateElement(selectedElement.id, (current) =>
                              current.kind === "text" ? { ...current, fill: nextColor } : current,
                            );
                          }}
                          className="h-11 w-full rounded-xl border border-border bg-card p-1"
                        />
                      </label>
                    </>
                  ) : null}

                  {isStrokeElement(selectedElement) ? (
                    <>
                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Color de linea</span>
                        <input
                          type="color"
                          value={selectedElement.stroke}
                          onChange={(event) => {
                            const nextColor = event.target.value;
                            updateElement(selectedElement.id, (current) =>
                              current.kind === "arrow" || current.kind === "line"
                                ? { ...current, stroke: nextColor }
                                : current,
                            );
                          }}
                          className="h-11 w-full rounded-xl border border-border bg-card p-1"
                        />
                      </label>

                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Grosor</span>
                        <input
                          type="range"
                          min={2}
                          max={12}
                          value={selectedElement.strokeWidth}
                          onChange={(event) => {
                            const strokeWidth = Number(event.target.value);
                            updateElement(selectedElement.id, (current) =>
                              current.kind === "arrow" || current.kind === "line"
                                ? { ...current, strokeWidth }
                                : current,
                            );
                          }}
                          className="accent-primary"
                        />
                      </label>
                    </>
                  ) : null}

                  {isFillElement(selectedElement) ? (
                    <>
                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Color de borde</span>
                        <input
                          type="color"
                          value={selectedElement.stroke}
                          onChange={(event) => {
                            const stroke = event.target.value;
                            updateElement(selectedElement.id, (current) =>
                              current.kind === "rect" || current.kind === "circle" ? { ...current, stroke } : current,
                            );
                          }}
                          className="h-11 w-full rounded-xl border border-border bg-card p-1"
                        />
                      </label>

                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Relleno</span>
                        <input
                          type="color"
                          value={selectedElement.fill}
                          onChange={(event) => {
                            const fill = event.target.value;
                            updateElement(selectedElement.id, (current) =>
                              current.kind === "rect" || current.kind === "circle" ? { ...current, fill } : current,
                            );
                          }}
                          className="h-11 w-full rounded-xl border border-border bg-card p-1"
                        />
                      </label>
                    </>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border border-dashed border-border bg-background px-4 py-5 text-sm text-muted-foreground">
                Selecciona un elemento para editarlo o usa Delete para quitarlo rapidamente.
              </div>
            )}
          </div>
        </aside>

        <div className="space-y-3">
          <div className="rounded-[28px] border border-border bg-card p-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span className="rounded-full bg-muted px-3 py-1">Modo: {toolMode === "draw" ? "Dibujo libre" : "Seleccion"}</span>
                <span className="rounded-full bg-muted px-3 py-1">Fondo: {backgrounds.find((item) => item.src === backgroundSrc)?.name ?? "Sin fondo"}</span>
                <span className="rounded-full bg-muted px-3 py-1">Elementos: {elements.length}</span>
                <span className="rounded-full bg-muted px-3 py-1">Trazos: {drawings.length}</span>
              </div>
              <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Arrastra, rota y escala con los tiradores del elemento</p>
            </div>
          </div>

          <div ref={containerRef} className="rounded-4xl border border-border bg-[linear-gradient(135deg,#f8fafc_0%,#eef4db_100%)] p-3 shadow-sm">
            <Stage
              ref={(node) => {
                stageRef.current = node;
              }}
              width={stageSize.width}
              height={stageSize.height}
              style={{ borderRadius: 24, background: "#eef2e2" }}
              onMouseDown={handleStageMouseDown}
              onMouseMove={handleStageMouseMove}
              onMouseUp={handleStageMouseUp}
              onTouchStart={handleStageMouseDown}
              onTouchMove={handleStageMouseMove}
              onTouchEnd={handleStageMouseUp}
              onClick={handleStageClick}
              onTap={handleStageClick}
            >
              <Layer>
                {backgroundSrc ? (
                  <CanvasImageShape
                    src={backgroundSrc}
                    x={0}
                    y={0}
                    width={stageSize.width}
                    height={stageSize.height}
                    rotation={0}
                    scaleX={1}
                    scaleY={1}
                    listening={false}
                    name="editor-background"
                    opacity={0.96}
                  />
                ) : null}

                <Rect x={0} y={0} width={stageSize.width} height={stageSize.height} stroke="rgba(15,23,42,0.16)" strokeWidth={2} cornerRadius={20} />

                {drawings.map((stroke) => (
                  <Line
                    key={stroke.id}
                    points={stroke.points}
                    stroke={stroke.stroke}
                    strokeWidth={stroke.strokeWidth}
                    tension={0.35}
                    lineCap="round"
                    lineJoin="round"
                    globalCompositeOperation="source-over"
                  />
                ))}

                {elements.map((element) => renderElement(element))}

                <Transformer
                  ref={(node) => {
                    transformerRef.current = node;
                  }}
                  rotateEnabled
                  borderStroke="#c7f703"
                  borderDash={[6, 4]}
                  anchorFill="#c7f703"
                  anchorStroke="#0f172a"
                  anchorSize={10}
                  enabledAnchors={["top-left", "top-right", "bottom-left", "bottom-right"]}
                />
              </Layer>
            </Stage>
          </div>
        </div>
      </div>
    </section>
  );
}