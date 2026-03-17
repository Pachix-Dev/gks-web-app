"use client";

import Image from "next/image";
import type Konva from "konva";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Arrow, Circle, Image as KonvaImage, Layer, Line, Rect, Stage, Text, Transformer } from "react-konva";
import type {
  ArrowHeadType,
  CircleElement,
  EditorAsset,
  EditorElement,
  LinePattern,
  RectElement,
  StrokeElement,
  TacticalEditorClientProps,
  TextElement,
  ToolPanel,
} from "./types";
import { FONT_OPTIONS, CATEGORY_HINTS, TOOL_PANELS } from "./constants";
import {
  buildCurvePoints,
  createStrokeElement,
  lineAngleDegrees,
  markerSize,
  toDash,
} from "./geometry";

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
  return element?.kind === "arrow" || element?.kind === "line" || element?.kind === "draw";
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

  const [activePanel, setActivePanel] = useState<ToolPanel>("elements");
  const [isMenuCollapsed, setIsMenuCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);
  const [backgroundSrc, setBackgroundSrc] = useState<string>(backgrounds[0]?.src ?? "");
  const [elements, setElements] = useState<EditorElement[]>([]);
  const [textDraft, setTextDraft] = useState("Bloqueo frontal");
  const [fontFamily, setFontFamily] = useState(FONT_OPTIONS[0]);
  const [fontSize, setFontSize] = useState(26);
  const [fontColor, setFontColor] = useState("#ffffff");
  const [assetSearch, setAssetSearch] = useState("");
  const [stageSize, setStageSize] = useState({ width: 960, height: 600 });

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

  const orderedLayers = useMemo(() => {
    return [...elements].reverse();
  }, [elements]);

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

    const selected = elements.find((item) => item.id === selectedId) ?? null;
    if (isStrokeElement(selected) || selected?.locked) {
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
        visible: true,
        locked: false,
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
        visible: true,
        locked: false,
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
        visible: true,
        locked: false,
      },
    ]);

    setSelectedId(nextId);
  };

  const addArrowElement = (variant: "solid" | "dashed") => {
    const startX = stageSize.width / 2 - 130;
    const startY = stageSize.height / 2;
    const endX = stageSize.width / 2 + 130;
    const endY = stageSize.height / 2;
    const pattern: LinePattern = variant === "dashed" ? "dashed" : "solid";

    setElements((current) => [...current, createStrokeElement(createId, "arrow", startX, startY, endX, endY, "#2563eb", 4, pattern)]);
  };

  const addLineElement = () => {
    const startX = stageSize.width / 2 - 140;
    const startY = stageSize.height / 2;
    const endX = stageSize.width / 2 + 140;
    const endY = stageSize.height / 2;

    setElements((current) => [...current, createStrokeElement(createId, "line", startX, startY, endX, endY, "#2563eb", 4, "discontinuous")]);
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
        opacity: 1,
        cornerRadius: 18,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        visible: true,
        locked: false,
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
        opacity: 1,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        visible: true,
        locked: false,
      },
    ]);
  };

  const handleStageClick = (event: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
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
    setSelectedId(null);
  };

  const bringElementToFront = (id: string) => {
    setElements((current) => {
      const target = current.find((item) => item.id === id);
      if (!target) return current;

      return [...current.filter((item) => item.id !== id), target];
    });
  };

  const sendElementToBack = (id: string) => {
    setElements((current) => {
      const target = current.find((item) => item.id === id);
      if (!target) return current;

      return [target, ...current.filter((item) => item.id !== id)];
    });
  };

  const reorderLayers = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) {
      return;
    }

    setElements((current) => {
      const visibleOrder = [...current].reverse();
      const sourceIndex = visibleOrder.findIndex((item) => item.id === sourceId);
      const targetIndex = visibleOrder.findIndex((item) => item.id === targetId);

      if (sourceIndex < 0 || targetIndex < 0) {
        return current;
      }

      const nextOrder = [...visibleOrder];
      const [moved] = nextOrder.splice(sourceIndex, 1);
      nextOrder.splice(targetIndex, 0, moved);

      return nextOrder.reverse();
    });

    setSelectedId(sourceId);
  };

  const toggleElementVisibility = (id: string) => {
    updateElement(id, (current) => ({ ...current, visible: !current.visible }));
  };

  const toggleElementLock = (id: string) => {
    updateElement(id, (current) => ({ ...current, locked: !current.locked }));
  };

  const updateStrokePoints = (id: string, nextPoints: StrokeElement["points"]) => {
    updateElement(id, (current) => {
      if (!isStrokeElement(current)) {
        return current;
      }

      return { ...current, points: nextPoints };
    });
  };

  const renderCustomHead = (
    markerId: string,
    type: ArrowHeadType,
    x: number,
    y: number,
    direction: { x: number; y: number },
    stroke: string,
    strokeWidth: number,
  ) => {
    if (type === "none" || type === "triangle") {
      return null;
    }

    const size = markerSize(strokeWidth);
    const angle = lineAngleDegrees(direction);

    if (type === "circle") {
      return <Circle key={markerId} x={x} y={y} radius={size * 0.38} fill={stroke} listening={false} />;
    }

    if (type === "square") {
      return (
        <Rect
          key={markerId}
          x={x}
          y={y}
          width={size * 0.7}
          height={size * 0.7}
          offsetX={(size * 0.7) / 2}
          offsetY={(size * 0.7) / 2}
          fill={stroke}
          rotation={angle}
          listening={false}
        />
      );
    }

    return (
      <Line
        key={markerId}
        x={x}
        y={y}
        points={[-size * 0.45, 0, size * 0.45, 0]}
        stroke={stroke}
        strokeWidth={Math.max(2, strokeWidth * 0.8)}
        rotation={angle + 90}
        lineCap="round"
        listening={false}
      />
    );
  };

  const renderElement = (element: EditorElement) => {
    if (!element.visible) {
      return null;
    }

    const commonProps = {
      x: element.x,
      y: element.y,
      rotation: element.rotation,
      scaleX: element.scaleX,
      scaleY: element.scaleY,
      draggable: !element.locked,
      onClick: () => setSelectedId(element.id),
      onTap: () => setSelectedId(element.id),
      onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => {
        if (element.locked) {
          return;
        }
        const node = event.target;
        updateElement(element.id, (current) => ({ ...current, x: node.x(), y: node.y() }));
      },
      onTransformEnd: (event: Konva.KonvaEventObject<Event>) => {
        if (element.locked) {
          return;
        }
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
      const geometry = buildCurvePoints(element.points, element.curveStrength);
      const dash = toDash(element.pattern);
      const hasStartTriangle = element.startHead === "triangle";
      const hasEndTriangle = element.endHead === "triangle";

      return (
        <>
          <Arrow
            key={element.id}
            ref={(node) => {
              nodeRefs.current[element.id] = node;
            }}
            points={geometry.points}
            stroke={element.stroke}
            fill={element.stroke}
            strokeWidth={element.strokeWidth}
            dash={dash}
            pointerLength={markerSize(element.strokeWidth)}
            pointerWidth={markerSize(element.strokeWidth) * 0.7}
            pointerAtBeginning={hasStartTriangle}
            pointerAtEnding={hasEndTriangle}
            lineCap="round"
            lineJoin="round"
            {...commonProps}
          />

          {renderCustomHead(
            `${element.id}-start-custom`,
            element.startHead,
            geometry.start.x + element.x,
            geometry.start.y + element.y,
            geometry.startDirection,
            element.stroke,
            element.strokeWidth,
          )}

          {renderCustomHead(
            `${element.id}-end-custom`,
            element.endHead,
            geometry.end.x + element.x,
            geometry.end.y + element.y,
            geometry.endDirection,
            element.stroke,
            element.strokeWidth,
          )}

          {selectedId === element.id ? (
            <>
              <Circle
                x={geometry.start.x + element.x}
                y={geometry.start.y + element.y}
                radius={8}
                fill="#c7f703"
                stroke="#0f172a"
                strokeWidth={2}
                draggable={!element.locked}
                onDragMove={(event) => {
                  if (element.locked) {
                    return;
                  }
                  const nextX = event.target.x() - element.x;
                  const nextY = event.target.y() - element.y;
                  updateStrokePoints(element.id, [nextX, nextY, element.points[2], element.points[3], element.points[4], element.points[5]]);
                }}
              />
              <Circle
                x={geometry.end.x + element.x}
                y={geometry.end.y + element.y}
                radius={8}
                fill="#c7f703"
                stroke="#0f172a"
                strokeWidth={2}
                draggable={!element.locked}
                onDragMove={(event) => {
                  if (element.locked) {
                    return;
                  }
                  const nextX = event.target.x() - element.x;
                  const nextY = event.target.y() - element.y;
                  updateStrokePoints(element.id, [element.points[0], element.points[1], element.points[2], element.points[3], nextX, nextY]);
                }}
              />
              <Circle
                x={geometry.curveHandle.x + element.x}
                y={geometry.curveHandle.y + element.y}
                radius={7}
                fill="#38bdf8"
                stroke="#0f172a"
                strokeWidth={2}
                draggable={!element.locked}
                onDragMove={(event) => {
                  if (element.locked) {
                    return;
                  }
                  const nextX = event.target.x() - element.x;
                  const nextY = event.target.y() - element.y;
                  const startX = element.points[0];
                  const startY = element.points[1];
                  const endX = element.points[4];
                  const endY = element.points[5];
                  const midX = (startX + endX) / 2;
                  const midY = (startY + endY) / 2;
                  const strength = Math.max(element.curveStrength, 0.01);
                  const blendedControlX = 2 * nextX - midX;
                  const blendedControlY = 2 * nextY - midY;
                  const rawControlX = midX + (blendedControlX - midX) / strength;
                  const rawControlY = midY + (blendedControlY - midY) / strength;

                  updateStrokePoints(element.id, [startX, startY, rawControlX, rawControlY, endX, endY]);
                }}
              />
            </>
          ) : null}
        </>
      );
    }

    if (element.kind === "line" || element.kind === "draw") {
      const geometry = buildCurvePoints(element.points, element.curveStrength);
      const dash = toDash(element.pattern);

      return (
        <>
          <Line
            key={element.id}
            ref={(node) => {
              nodeRefs.current[element.id] = node;
            }}
            points={geometry.points}
            stroke={element.stroke}
            strokeWidth={element.strokeWidth}
            dash={dash}
            lineCap="round"
            lineJoin="round"
            {...commonProps}
          />

          {renderCustomHead(
            `${element.id}-start-custom`,
            element.startHead,
            geometry.start.x + element.x,
            geometry.start.y + element.y,
            geometry.startDirection,
            element.stroke,
            element.strokeWidth,
          )}

          {renderCustomHead(
            `${element.id}-end-custom`,
            element.endHead,
            geometry.end.x + element.x,
            geometry.end.y + element.y,
            geometry.endDirection,
            element.stroke,
            element.strokeWidth,
          )}

          {selectedId === element.id ? (
            <>
              <Circle
                x={geometry.start.x + element.x}
                y={geometry.start.y + element.y}
                radius={8}
                fill="#c7f703"
                stroke="#0f172a"
                strokeWidth={2}
                draggable={!element.locked}
                onDragMove={(event) => {
                  if (element.locked) {
                    return;
                  }
                  const nextX = event.target.x() - element.x;
                  const nextY = event.target.y() - element.y;
                  updateStrokePoints(element.id, [nextX, nextY, element.points[2], element.points[3], element.points[4], element.points[5]]);
                }}
              />
              <Circle
                x={geometry.end.x + element.x}
                y={geometry.end.y + element.y}
                radius={8}
                fill="#c7f703"
                stroke="#0f172a"
                strokeWidth={2}
                draggable={!element.locked}
                onDragMove={(event) => {
                  if (element.locked) {
                    return;
                  }
                  const nextX = event.target.x() - element.x;
                  const nextY = event.target.y() - element.y;
                  updateStrokePoints(element.id, [element.points[0], element.points[1], element.points[2], element.points[3], nextX, nextY]);
                }}
              />
              <Circle
                x={geometry.curveHandle.x + element.x}
                y={geometry.curveHandle.y + element.y}
                radius={7}
                fill="#38bdf8"
                stroke="#0f172a"
                strokeWidth={2}
                draggable={!element.locked}
                onDragMove={(event) => {
                  if (element.locked) {
                    return;
                  }
                  const nextX = event.target.x() - element.x;
                  const nextY = event.target.y() - element.y;
                  const startX = element.points[0];
                  const startY = element.points[1];
                  const endX = element.points[4];
                  const endY = element.points[5];
                  const midX = (startX + endX) / 2;
                  const midY = (startY + endY) / 2;
                  const strength = Math.max(element.curveStrength, 0.01);
                  const blendedControlX = 2 * nextX - midX;
                  const blendedControlY = 2 * nextY - midY;
                  const rawControlX = midX + (blendedControlX - midX) / strength;
                  const rawControlY = midY + (blendedControlY - midY) / strength;

                  updateStrokePoints(element.id, [startX, startY, rawControlX, rawControlY, endX, endY]);
                }}
              />
            </>
          ) : null}
        </>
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

  const renderRailIcon = (panelId: ToolPanel) => {
    if (panelId === "elements") {
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="4" width="6" height="6" rx="1" />
          <rect x="14" y="4" width="6" height="6" rx="1" />
          <rect x="4" y="14" width="6" height="6" rx="1" />
          <path d="M14 17h6" />
        </svg>
      );
    }

    if (panelId === "text") {
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 6h16" />
          <path d="M12 6v12" />
          <path d="M8 18h8" />
        </svg>
      );
    }

    if (panelId === "upload") {
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 16V5" />
          <path d="m8 9 4-4 4 4" />
          <rect x="4" y="16" width="16" height="4" rx="1" />
        </svg>
      );
    }

    if (panelId === "backgrounds") {
      return (
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="8" cy="9" r="1.5" />
          <path d="m5 17 4-4 3 3 3-2 4 3" />
        </svg>
      );
    }

    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="5" y="4" width="14" height="4" rx="1" />
        <rect x="5" y="10" width="14" height="4" rx="1" />
        <rect x="5" y="16" width="14" height="4" rx="1" />
      </svg>
    );
  };

  return (
    <section className="space-y-4">
      
      <div className={isMenuCollapsed ? "grid gap-4 xl:grid-cols-[72px_minmax(0,1fr)]" : "grid gap-4 xl:grid-cols-[420px_minmax(0,1fr)]"}>
        <aside className="rounded-[28px] border border-border bg-card shadow-sm">
          <div className="flex min-h-190">
            <div className="w-18 border-r border-border bg-muted/40 p-2">
              <button
                type="button"
                onClick={() => setIsMenuCollapsed((current) => !current)}
                className="mb-2 w-full rounded-xl border border-border bg-background px-2 py-2 text-xs font-medium text-foreground hover:bg-muted flex justify-center"
                title={isMenuCollapsed ? "Abrir menu" : "Colapsar menu"}
              >
                {isMenuCollapsed ? <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" /><path d="M9 4v16" /><path d="M14 10l2 2l-2 2" /></svg> 
                : <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12" /><path d="M9 4v16" /><path d="M15 10l-2 2l2 2" /></svg>}
              </button>

              <div className="space-y-2">
                {TOOL_PANELS.map((panel) => {
                  const active = panel.id === activePanel;

                  return (
                    <button
                      key={panel.id}
                      type="button"
                      onClick={() => {
                        setActivePanel(panel.id);
                        setIsMenuCollapsed(false);
                      }}
                      className={`w-full rounded-xl px-2 py-3 text-center text-[11px] font-medium transition ${
                        active ? "bg-primary text-primary-foreground" : "border border-border bg-background text-foreground hover:bg-muted"
                      }`}
                      title={panel.label}
                    >
                      <span className="flex items-center justify-center">{renderRailIcon(panel.id)}</span>
                      <span className="sr-only">{panel.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {!isMenuCollapsed ? (
              <div className="flex-1 p-4 space-y-4">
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

            {activePanel === "layers" ? (
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-card-foreground">Layers</h3>
                  <p className="mt-1 text-xs text-muted-foreground">Controla visibilidad, bloqueo y orden de cada elemento.</p>
                </div>

                <div className="max-h-105 space-y-2 overflow-y-auto pr-1">
                  {orderedLayers.map((item) => {
                      const selected = item.id === selectedId;
                      const isDropTarget = dragOverLayerId === item.id && draggedLayerId !== item.id;
                      const layerName = `${item.kind}-${item.id.slice(-4)}`;

                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={() => {
                            setDraggedLayerId(item.id);
                            setSelectedId(item.id);
                          }}
                          onDragOver={(event) => {
                            event.preventDefault();
                            setDragOverLayerId(item.id);
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (draggedLayerId) {
                              reorderLayers(draggedLayerId, item.id);
                            }
                            setDraggedLayerId(null);
                            setDragOverLayerId(null);
                          }}
                          onDragEnd={() => {
                            setDraggedLayerId(null);
                            setDragOverLayerId(null);
                          }}
                          className={`rounded-2xl border px-3 py-2 transition ${
                            selected
                              ? "border-primary bg-muted"
                              : isDropTarget
                                ? "border-primary/60 bg-primary/5"
                                : "border-border bg-background"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedId(item.id)}
                              className="text-left text-sm font-medium text-foreground"
                            >
                              {layerName}
                            </button>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleElementVisibility(item.id)}
                                className="rounded-md border border-border px-2 py-1 text-[11px] text-foreground hover:bg-muted"
                                title={item.visible ? "Ocultar" : "Mostrar"}
                              >
                                {item.visible ? "Ver" : "Off"}
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleElementLock(item.id)}
                                className="rounded-md border border-border px-2 py-1 text-[11px] text-foreground hover:bg-muted"
                                title={item.locked ? "Desbloquear" : "Bloquear"}
                              >
                                {item.locked ? "Lock" : "Free"}
                              </button>
                              <button
                                type="button"
                                onClick={() => bringElementToFront(item.id)}
                                className="rounded-md border border-border px-2 py-1 text-[11px] text-foreground hover:bg-muted"
                                title="Traer al frente"
                              >
                                Front
                              </button>
                              <button
                                type="button"
                                onClick={() => sendElementToBack(item.id)}
                                className="rounded-md border border-border px-2 py-1 text-[11px] text-foreground hover:bg-muted"
                                title="Enviar atras"
                              >
                                Back
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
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

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => bringElementToFront(selectedElement.id)}
                    className="rounded-xl border border-border px-3 py-2 text-xs text-foreground transition hover:bg-muted"
                  >
                    Traer al frente
                  </button>
                  <button
                    type="button"
                    onClick={() => sendElementToBack(selectedElement.id)}
                    className="rounded-xl border border-border px-3 py-2 text-xs text-foreground transition hover:bg-muted"
                  >
                    Enviar atras
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleElementVisibility(selectedElement.id)}
                    className="rounded-xl border border-border px-3 py-2 text-xs text-foreground transition hover:bg-muted"
                  >
                    {selectedElement.visible ? "Ocultar" : "Mostrar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleElementLock(selectedElement.id)}
                    className="rounded-xl border border-border px-3 py-2 text-xs text-foreground transition hover:bg-muted"
                  >
                    {selectedElement.locked ? "Desbloquear" : "Bloquear"}
                  </button>
                </div>

                <div className="mt-4 grid gap-3">
                  {!isStrokeElement(selectedElement) ? (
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
                  ) : null}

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
                      <p className="rounded-xl bg-muted px-3 py-2 text-xs text-muted-foreground">Manipula en el lienzo: handle verde inicio/fin, handle azul para curva.</p>

                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Color de linea</span>
                        <input
                          type="color"
                          value={selectedElement.stroke}
                          onChange={(event) => {
                            const nextColor = event.target.value;
                            updateElement(selectedElement.id, (current) =>
                              current.kind === "arrow" || current.kind === "line"
                                || current.kind === "draw"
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
                              current.kind === "arrow" || current.kind === "line" || current.kind === "draw"
                                ? { ...current, strokeWidth }
                                : current,
                            );
                          }}
                          className="accent-primary"
                        />
                      </label>

                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Tipo de linea</span>
                        <select
                          value={selectedElement.pattern}
                          onChange={(event) => {
                            const pattern = event.target.value as LinePattern;
                            updateElement(selectedElement.id, (current) =>
                              isStrokeElement(current) ? { ...current, pattern } : current,
                            );
                          }}
                          className="rounded-2xl border border-border bg-card px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                        >
                          <option value="solid">Solida</option>
                          <option value="dashed">Punteada</option>
                          <option value="dotted">Puntos</option>
                          <option value="discontinuous">Discontinua</option>
                        </select>
                      </label>

                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Punta inicio</span>
                        <select
                          value={selectedElement.startHead}
                          onChange={(event) => {
                            const startHead = event.target.value as ArrowHeadType;
                            updateElement(selectedElement.id, (current) =>
                              isStrokeElement(current) ? { ...current, startHead } : current,
                            );
                          }}
                          className="rounded-2xl border border-border bg-card px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                        >
                          <option value="none">Sin punta</option>
                          <option value="triangle">Triangulo</option>
                          <option value="circle">Circulo</option>
                          <option value="square">Cuadrado</option>
                          <option value="bar">Barra</option>
                        </select>
                      </label>

                      <label className="flex flex-col gap-2">
                        <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">Punta final</span>
                        <select
                          value={selectedElement.endHead}
                          onChange={(event) => {
                            const endHead = event.target.value as ArrowHeadType;
                            updateElement(selectedElement.id, (current) =>
                              isStrokeElement(current) ? { ...current, endHead } : current,
                            );
                          }}
                          className="rounded-2xl border border-border bg-card px-3 py-3 text-sm text-foreground outline-none transition focus:ring-2 focus:ring-primary"
                        >
                          <option value="none">Sin punta</option>
                          <option value="triangle">Triangulo</option>
                          <option value="circle">Circulo</option>
                          <option value="square">Cuadrado</option>
                          <option value="bar">Barra</option>
                        </select>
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
            ) : null}
          </div>
        </aside>

        <div className="space-y-3">
          <div className="rounded-[28px] border border-border bg-card p-3 shadow-sm space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span className="rounded-full bg-muted px-3 py-1">Fondo: {backgrounds.find((item) => item.src === backgroundSrc)?.name ?? "Sin fondo"}</span>
                <span className="rounded-full bg-muted px-3 py-1">Elementos: {elements.length}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => selectedId && bringElementToFront(selectedId)}
                disabled={!selectedId}
                className="rounded-full border border-border px-4 py-2 text-sm text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                Traer al frente
              </button>
              <button
                type="button"
                onClick={() => selectedId && sendElementToBack(selectedId)}
                disabled={!selectedId}
                className="rounded-full border border-border px-4 py-2 text-sm text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
              >
                Enviar atras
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

          <div ref={containerRef} className="relative">
            {selectedElement ? (
              <div className="pointer-events-none absolute right-3 top-3 z-20 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => bringElementToFront(selectedElement.id)}
                  className="pointer-events-auto rounded-full border border-border bg-background/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm backdrop-blur hover:bg-muted"
                >
                  Frente
                </button>
                <button
                  type="button"
                  onClick={() => sendElementToBack(selectedElement.id)}
                  className="pointer-events-auto rounded-full border border-border bg-background/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-sm backdrop-blur hover:bg-muted"
                >
                  Atras
                </button>
              </div>
            ) : null}
            <Stage
              ref={(node) => {
                stageRef.current = node;
              }}
              width={stageSize.width}
              height={stageSize.height}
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

                <Rect x={0} y={0} width={stageSize.width} height={stageSize.height} stroke="rgba(15,23,42,0.16)" strokeWidth={2} />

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