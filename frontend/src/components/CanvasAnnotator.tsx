import React, { useState, useRef, useCallback, useEffect } from 'react'
import { Annotation } from '../App'

interface CanvasAnnotatorProps {
  imageUrl: string
  annotations: Annotation[]
  onAnnotationsChange: (annotations: Annotation[]) => void
  onBack: () => void
  onComplete: () => void
}

const HIT_RADIUS = 15
const MIN_ZOOM = 0.1
const MAX_ZOOM = 4
const ZOOM_STEP = 0.25
const CANVAS_MAX_HEIGHT = 600

const TYPE_LABELS: Record<'entrance' | 'exit' | 'obstacle', string> = {
  entrance: '入口',
  exit: '出口',
  obstacle: '障碍物',
}

const CanvasAnnotator: React.FC<CanvasAnnotatorProps> = ({
  imageUrl,
  annotations,
  onAnnotationsChange,
  onBack,
  onComplete
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const historyRef = useRef<Annotation[][]>([])
  const historyIndexRef = useRef(-1)
  const didDragRef = useRef(false)
  const annotationsRef = useRef(annotations)

  const [selectedType, setSelectedType] = useState<'entrance' | 'exit' | 'obstacle'>('entrance')
  const [imageLoaded, setImageLoaded] = useState(false)
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 })
  const [zoom, setZoom] = useState(1)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [historyIndex, setHistoryIndex] = useState(-1)

  const canUndo = historyIndex > 0
  const canRedo = historyIndex < historyRef.current.length - 1

  const drawAnnotation = useCallback((ctx: CanvasRenderingContext2D, annotation: Annotation) => {
    const { x, y, type } = annotation

    ctx.beginPath()
    ctx.arc(x, y, 10, 0, 2 * Math.PI)

    switch (type) {
      case 'entrance':
        ctx.fillStyle = 'rgba(34, 197, 94, 0.8)'
        ctx.strokeStyle = '#16a34a'
        break
      case 'exit':
        ctx.fillStyle = 'rgba(239, 68, 68, 0.8)'
        ctx.strokeStyle = '#dc2626'
        break
      case 'obstacle':
        ctx.fillStyle = 'rgba(107, 114, 128, 0.8)'
        ctx.strokeStyle = '#4b5563'
        break
    }

    ctx.fill()
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = 'white'
    ctx.font = 'bold 12px Arial'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const label = type.charAt(0).toUpperCase()
    ctx.fillText(label, x, y)
  }, [])

  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current
    const img = imageRef.current
    if (!canvas || !img || !imageLoaded) {
      console.log('[CanvasAnnotator] redrawCanvas: skipped', {
        hasCanvas: !!canvas,
        hasImage: !!img,
        imageLoaded,
      })
      return
    }

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      console.error('[CanvasAnnotator] redrawCanvas: cannot get 2d context')
      return
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0)
    annotations.forEach(annotation => drawAnnotation(ctx, annotation))
    console.log('[CanvasAnnotator] redrawCanvas: done', {
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
      annotationCount: annotations.length,
    })
  }, [annotations, drawAnnotation, imageLoaded])

  const computeFitZoom = useCallback(() => {
    const container = containerRef.current
    const img = imageRef.current
    if (!container || !img || !img.width || !img.height) {
      console.log('[CanvasAnnotator] computeFitZoom: missing container or image', {
        hasContainer: !!container,
        hasImage: !!img,
        imgWidth: img?.width,
        imgHeight: img?.height,
        containerWidth: container?.clientWidth,
        containerHeight: container?.clientHeight,
      })
      return 1
    }
    const availW = container.clientWidth - 4
    const availH = CANVAS_MAX_HEIGHT
    const z = Math.min(availW / img.width, availH / img.height, 1)
    const result = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(z * 100) / 100))
    console.log('[CanvasAnnotator] computeFitZoom:', { availW, availH, imgWidth: img.width, imgHeight: img.height, raw: z, result })
    return result
  }, [])

  const fitToWindow = useCallback(() => {
    setZoom(computeFitZoom())
  }, [computeFitZoom])

  const loadImage = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const img = new Image()
    img.onload = () => {
      imageRef.current = img
      canvas.width = img.width
      canvas.height = img.height
      setImageSize({ width: img.width, height: img.height })
      setImageLoaded(true)
      // Auto-fit the whole plan into view once the image dimensions are known.
      requestAnimationFrame(() => {
        const z = computeFitZoom()
        console.log('[CanvasAnnotator] image loaded', img.width, 'x', img.height, 'zoom=', z)
        setZoom(z)
      })
    }
    img.onerror = (e) => console.error('[CanvasAnnotator] image failed to load', e)
    img.src = imageUrl
  }, [imageUrl, computeFitZoom])

  useEffect(() => {
    annotationsRef.current = annotations
  }, [annotations])

  useEffect(() => {
    setImageLoaded(false)
    setImageSize({ width: 0, height: 0 })
    imageRef.current = null
    historyRef.current = []
    historyIndexRef.current = -1
    setHistoryIndex(-1)
    loadImage()
  }, [loadImage])

  useEffect(() => {
    redrawCanvas()
  }, [redrawCanvas])

  useEffect(() => {
    if (historyRef.current.length === 0) {
      historyRef.current = [annotations]
      historyIndexRef.current = 0
      setHistoryIndex(0)
    }
  }, [annotations])

  const applyAnnotations = useCallback(
    (newAnnotations: Annotation[], recordHistory = true) => {
      if (recordHistory) {
        const trimmed = historyRef.current.slice(0, historyIndexRef.current + 1)
        trimmed.push(newAnnotations)
        historyRef.current = trimmed
        historyIndexRef.current = trimmed.length - 1
        setHistoryIndex(trimmed.length - 1)
      }
      onAnnotationsChange(newAnnotations)
    },
    [onAnnotationsChange]
  )

  const undo = useCallback(() => {
    if (historyIndexRef.current <= 0) return
    historyIndexRef.current -= 1
    setHistoryIndex(historyIndexRef.current)
    onAnnotationsChange(historyRef.current[historyIndexRef.current])
  }, [onAnnotationsChange])

  const redo = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return
    historyIndexRef.current += 1
    setHistoryIndex(historyIndexRef.current)
    onAnnotationsChange(historyRef.current[historyIndexRef.current])
  }, [onAnnotationsChange])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return

      if (e.key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (e.key === 'y' || (e.key === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [undo, redo])

  const getCanvasCoords = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return { x: 0, y: 0 }

    const rect = canvas.getBoundingClientRect()
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height

    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    }
  }, [])

  const findAnnotationAt = useCallback(
    (x: number, y: number) => {
      for (let i = annotations.length - 1; i >= 0; i--) {
        const a = annotations[i]
        if (Math.hypot(a.x - x, a.y - y) <= HIT_RADIUS) return a
      }
      return null
    },
    [annotations]
  )

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getCanvasCoords(e)
    const hit = findAnnotationAt(x, y)

    if (hit) {
      didDragRef.current = false
      setDraggingId(hit.id)
    }
  }

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = getCanvasCoords(e)
    const hit = findAnnotationAt(x, y)
    setHoveredId(hit?.id ?? null)

    if (!draggingId) return

    didDragRef.current = true
    const updated = annotationsRef.current.map(a =>
      a.id === draggingId ? { ...a, x, y } : a
    )
    annotationsRef.current = updated
    onAnnotationsChange(updated)
  }

  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (draggingId) {
      if (didDragRef.current) {
        applyAnnotations(annotationsRef.current)
      }
      setDraggingId(null)
      didDragRef.current = false
      return
    }

    const { x, y } = getCanvasCoords(e)
    if (findAnnotationAt(x, y)) return

    const newAnnotation: Annotation = {
      id: Date.now().toString(),
      x,
      y,
      type: selectedType,
      label: `${selectedType}_${annotationsRef.current.filter(a => a.type === selectedType).length + 1}`
    }

    applyAnnotations([...annotationsRef.current, newAnnotation])
  }

  const handleMouseLeave = () => {
    setHoveredId(null)
    if (draggingId && didDragRef.current) {
      applyAnnotations(annotationsRef.current)
    }
    setDraggingId(null)
    didDragRef.current = false
  }

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    setZoom(prev => {
      const next = prev + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP)
      return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(next * 100) / 100))
    })
  }

  const handleClear = () => {
    applyAnnotations([])
  }

  const getCursor = () => {
    if (draggingId) return 'grabbing'
    if (hoveredId) return 'grab'
    return 'crosshair'
  }

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-semibold">添加标记</h2>
          <p className="text-gray-600">
            点击添加标注点，拖动可调整位置。Ctrl+Z / Ctrl+Y 撤销/重做，滚动鼠标滚轮缩放。
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={undo}
            disabled={!canUndo}
            className="btn-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            title="撤销 (Ctrl+Z)"
          >
            撤销
          </button>
          <button
            onClick={redo}
            disabled={!canRedo}
            className="btn-secondary disabled:opacity-50 disabled:cursor-not-allowed"
            title="重做 (Ctrl+Y)"
          >
            重做
          </button>
          <button onClick={handleClear} className="btn-secondary text-red-600">
            全部清除
          </button>
        </div>
      </div>

      {/* Annotation Type Selector */}
      <div className="flex gap-4 mb-6">
        <button
          onClick={() => setSelectedType('entrance')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 transition-colors ${
            selectedType === 'entrance'
              ? 'border-green-500 bg-green-50'
              : 'border-gray-200 hover:border-green-300'
          }`}
        >
          <div className="w-4 h-4 rounded-full bg-green-500" />
          <span>入口</span>
        </button>

        <button
          onClick={() => setSelectedType('exit')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 transition-colors ${
            selectedType === 'exit'
              ? 'border-red-500 bg-red-50'
              : 'border-gray-200 hover:border-red-300'
          }`}
        >
          <div className="w-4 h-4 rounded-full bg-red-500" />
          <span>出口</span>
        </button>

        <button
          onClick={() => setSelectedType('obstacle')}
          className={`flex items-center gap-2 px-4 py-2 rounded-lg border-2 transition-colors ${
            selectedType === 'obstacle'
              ? 'border-gray-500 bg-gray-50'
              : 'border-gray-200 hover:border-gray-300'
          }`}
        >
          <div className="w-4 h-4 rounded-full bg-gray-500" />
          <span>障碍物</span>
        </button>
      </div>

      {/* 缩放控制 */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <span className="text-sm text-gray-600 font-medium">缩放：</span>
        <button
          onClick={() => setZoom(prev => Math.max(MIN_ZOOM, prev - ZOOM_STEP))}
          disabled={zoom <= MIN_ZOOM}
          className="btn-secondary px-3 py-1 text-sm disabled:opacity-50"
        >
          −
        </button>
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={ZOOM_STEP}
          value={zoom}
          onChange={e => setZoom(parseFloat(e.target.value))}
          className="w-32"
        />
        <button
          onClick={() => setZoom(prev => Math.min(MAX_ZOOM, prev + ZOOM_STEP))}
          disabled={zoom >= MAX_ZOOM}
          className="btn-secondary px-3 py-1 text-sm disabled:opacity-50"
        >
          +
        </button>
        <span className="text-sm text-gray-600 w-12">{Math.round(zoom * 100)}%</span>
        <button
          onClick={fitToWindow}
          className="btn-secondary px-3 py-1 text-sm"
        >
          适应窗口
        </button>
        <button
          onClick={() => setZoom(1)}
          className="btn-secondary px-3 py-1 text-sm"
        >
          原始大小
        </button>
      </div>

      {/* 图例 */}
      <div className="bg-gray-50 rounded-lg p-4 mb-6">
        <h4 className="font-medium mb-2">图例：</h4>
        <div className="flex gap-6 text-sm">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-green-500" />
            <span>入口 (E)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-red-500" />
            <span>出口 (X)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-gray-500" />
            <span>障碍物 (O)</span>
          </div>
        </div>
      </div>

      {/* Canvas */}
      <div
        ref={containerRef}
        className="border-2 border-dashed border-gray-300 rounded-lg overflow-auto bg-gray-100"
        style={{ maxHeight: '600px' }}
        onWheel={handleWheel}
      >
        {!imageLoaded && (
          <div className="p-8 text-center text-gray-500">
            图片加载中…
          </div>
        )}
        <div
          style={{
            width: imageLoaded ? imageSize.width * zoom : undefined,
            height: imageLoaded ? imageSize.height * zoom : undefined,
          }}
        >
          <canvas
            ref={canvasRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseLeave}
            className={imageLoaded ? 'block' : 'hidden'}
            style={{
              width: imageLoaded ? imageSize.width * zoom : undefined,
              height: imageLoaded ? imageSize.height * zoom : undefined,
              cursor: getCursor(),
            }}
          />
        </div>
        <img
          src={imageUrl}
          alt="平面图"
          className="hidden"
          onLoad={loadImage}
        />
      </div>

      {/* 标注列表 */}
      {annotations.length > 0 && (
        <div className="mt-6">
          <h4 className="font-medium mb-2">标注（{annotations.length} 个）：</h4>
          <div className="max-h-40 overflow-y-auto bg-gray-50 rounded-lg p-3">
            {annotations.map((annotation, index) => (
              <div
                key={annotation.id}
                className="flex items-center justify-between py-1 px-2 hover:bg-gray-100 rounded"
              >
                <span className="text-sm">
                  {index + 1}. {TYPE_LABELS[annotation.type]} ({Math.round(annotation.x)}, {Math.round(annotation.y)})
                </span>
                <div
                  className={`w-3 h-3 rounded-full ${
                    annotation.type === 'entrance'
                      ? 'bg-green-500'
                      : annotation.type === 'exit'
                      ? 'bg-red-500'
                      : 'bg-gray-500'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 操作按钮 */}
      <div className="flex justify-between gap-4 mt-6">
        <button onClick={onBack} className="btn-secondary">
          ← 返回上一步
        </button>
        <div className="flex gap-4">
          <button onClick={handleClear} className="btn-secondary">
            重新开始
          </button>
          <button
            onClick={onComplete}
            disabled={annotations.length === 0}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            下一步：导入队伍 →
          </button>
        </div>
      </div>
    </div>
  )
}

export default CanvasAnnotator
