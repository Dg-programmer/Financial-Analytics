import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const palette = {
  light: { positive: '#248170', negative: '#ba664f', discounted: '#6488b3', grid: '#d2e0d6', axis: '#9cb6ac' },
  dark: { positive: '#4db19d', negative: '#de8c73', discounted: '#88aee0', grid: '#334b50', axis: '#708e8d' },
}
const cameraStart = new THREE.Vector3(7.4, 6.7, 15.5)
const cameraTarget = new THREE.Vector3(0, 1.6, 0)
const genericFormat = (number) => number.toLocaleString('en-US', { maximumFractionDigits: 2 })

function deleteMeshes(group) {
  group.traverse((object) => {
    object.geometry?.dispose()
    object.material?.dispose()
  })
  group.clear()
}

function addLines(group, data, color) {
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(data, 3))
  group.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color })))
}

function chartScale(points) {
  const values = points.flatMap((point) => Number.isFinite(point.secondary) ? [point.value, point.secondary] : [point.value])
  const low = Math.min(0, ...values)
  const high = Math.max(0, ...values)
  const range = high - low || 1
  return { low, high: low + range, range }
}

function FlatChart({ points, selected, onSelect, format, secondaryLabel, colors }) {
  const { low, range } = chartScale(points)
  const zero = -low / range * 100
  return <div className="flat-chart" style={{ '--zero': `${zero}%` }}>
    {points.map((point, index) => <button type="button" key={index} className={`flat-column ${selected === index ? 'is-selected' : ''} ${secondaryLabel ? 'is-paired' : ''}`} onClick={() => onSelect(index)} aria-label={`${point.label}, ${format(point.value)}${Number.isFinite(point.secondary) ? `, ${secondaryLabel}: ${format(point.secondary)}` : ''}`} aria-pressed={selected === index}>
      <i style={{ background: point.value < 0 ? colors.negative : colors.positive, height: `${Math.abs(point.value) / range * 100}%`, bottom: point.value < 0 ? `${zero + point.value / range * 100}%` : `${zero}%` }} />
      {Number.isFinite(point.secondary) && <i className="flat-discounted" style={{ background: colors.discounted, height: `${Math.abs(point.secondary) / range * 100}%`, bottom: point.secondary < 0 ? `${zero + point.secondary / range * 100}%` : `${zero}%` }} />}
      {(points.length < 13 || index % (Math.ceil(points.length / 10)) === 0 || index === points.length - 1) && <span>{point.label}</span>}
    </button>)}
  </div>
}

export default function CashFlowChart({ points, format = genericFormat, formatAxis = format, title = 'Cash-flow timeline', secondaryLabel = '', theme = 'light' }) {
  const colors = palette[theme]
  const host = useRef(null)
  const canvas = useRef(null)
  const labelLayer = useRef(null)
  const view = useRef(null)
  const [flat, setFlat] = useState(false)
  const [selected, setSelected] = useState(null)
  const [hovered, setHovered] = useState(null)

  useEffect(() => {
    if (flat || !canvas.current || !host.current) return
    const element = canvas.current
    const container = host.current
    let renderer
    try {
      const context = element.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
      if (!context) { setFlat(true); return }
      renderer = new THREE.WebGLRenderer({ canvas: element, context, alpha: true, antialias: true })
    } catch {
      setFlat(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
    renderer.setClearColor(0xffffff, 0)
    const scene = new THREE.Scene()
    const camera = new THREE.OrthographicCamera(-7.8, 7.8, 4, -4, .01, 100)
    camera.position.copy(cameraStart)
    const orbit = new OrbitControls(camera, element)
    orbit.target.copy(cameraTarget)
    orbit.enableZoom = false
    orbit.enablePan = false
    orbit.minPolarAngle = .65
    orbit.maxPolarAngle = 1.47
    orbit.minAzimuthAngle = -.73
    orbit.maxAzimuthAngle = .8
    orbit.update()
    orbit.saveState()
    scene.add(new THREE.HemisphereLight(0xffffff, 0xc2d1cd, 1.7))
    const light = new THREE.DirectionalLight(0xffffff, 1.55)
    light.position.set(-4, 8, 5)
    scene.add(light)
    const objects = new THREE.Group()
    scene.add(objects)

    let width = 1
    let height = 1
    const projected = new THREE.Vector3()
    const render = () => {
      renderer.render(scene, camera)
      for (const { node, position } of view.current?.labels ?? []) {
        projected.copy(position).project(camera)
        const px = (projected.x + 1) * width / 2
        const inset = node.offsetWidth / 2 + 1
        node.style.left = `${Math.max(inset, Math.min(width - inset, px))}px`
        const py = (1 - projected.y) * height / 2
        node.style.top = `${Math.max(8, Math.min(height - 8, py))}px`
      }
    }
    const resize = () => {
      width = Math.max(1, container.clientWidth)
      height = Math.max(1, container.clientHeight)
      const ratio = width / height
      const size = Math.max(3.24, 7.1 / ratio)
      camera.left = -size * ratio
      camera.right = size * ratio
      camera.top = size
      camera.bottom = -size
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      render()
    }

    view.current = { camera, orbit, objects, labels: [], render }
    const observer = new ResizeObserver(resize)
    const onLost = (event) => { event.preventDefault(); setFlat(true) }
    observer.observe(container)
    element.addEventListener('webglcontextlost', onLost)
    orbit.addEventListener('change', render)
    resize()

    return () => {
      observer.disconnect()
      element.removeEventListener('webglcontextlost', onLost)
      orbit.removeEventListener('change', render)
      orbit.dispose()
      deleteMeshes(objects)
      renderer.dispose()
      view.current = null
    }
  }, [flat])

  useEffect(() => {
    const plot = view.current
    const labels = labelLayer.current
    const element = canvas.current
    if (!plot || !labels || !element || !points.length) return
    const { low, high, range } = chartScale(points)
    const height = 3.85
    const zero = -low / range * height
    const width = 11.8
    const step = width / points.length
    const chartDepth = 1.9
    const left = -width / 2
    const right = width / 2
    const xFor = (index) => left + (index + .5) * step
    const yFor = (value) => (value - low) / range * height

    const label = (value, x, y, z, tick) => {
      const node = document.createElement('span')
      node.textContent = value
      node.className = tick ? 'plot-label is-tick' : 'plot-label'
      labels.appendChild(node)
      plot.labels.push({ node, position: new THREE.Vector3(x, y, z) })
    }

    const lines = []
    const dataTicks = [...new Set([low, low + range / 2, high, 0])].filter((value) => value === 0 || Math.abs(value) / range >= .12)
    for (const value of dataTicks) {
      const y = yFor(value)
      lines.push(left, y, -chartDepth / 2, right, y, -chartDepth / 2)
      label(formatAxis(value), left - .59, y, -chartDepth / 2 - .08, true)
    }
    for (let index = 0; index <= points.length; index++) {
      const x = left + index * step
      lines.push(x, zero, -chartDepth / 2, x, zero, chartDepth / 2)
    }
    addLines(plot.objects, lines, colors.grid)
    addLines(plot.objects, [left, zero, chartDepth / 2, right, zero, chartDepth / 2, left, 0, -chartDepth / 2, left, height, -chartDepth / 2], colors.axis)

    const addBar = (value, index, color, offset) => {
      const length = Math.max(.025, Math.abs(yFor(value) - zero))
      const dimensions = secondaryLabel ? Math.min(.4, step * .29) : Math.min(.87, step * .67)
      const box = new THREE.BoxGeometry(dimensions, length, 1.05)
      const material = new THREE.MeshStandardMaterial({ color, roughness: .75 })
      const bar = new THREE.Mesh(box, material)
      bar.position.set(xFor(index) + offset, zero + (value < 0 ? -length / 2 : length / 2), 0)
      bar.userData.index = index
      plot.objects.add(bar)
      return bar
    }

    const bars = points.flatMap((point, index) => {
      if (points.length <= 12 || index % Math.ceil(points.length / 10) === 0 || index === points.length - 1) {
        label(point.label, xFor(index), -.24, chartDepth / 2 + .18, false)
      }
      const offset = secondaryLabel ? Math.min(.235, step * .18) : 0
      const bars = [addBar(point.value, index, point.value < 0 ? colors.negative : colors.positive, -offset)]
      if (Number.isFinite(point.secondary)) bars.push(addBar(point.secondary, index, colors.discounted, offset))
      return bars
    })

    const cursor = new THREE.Vector2()
    const ray = new THREE.Raycaster()
    let pointerStart = null
    const hit = (event) => {
      const box = element.getBoundingClientRect()
      cursor.set((event.clientX - box.left) / box.width * 2 - 1, 1 - (event.clientY - box.top) / box.height * 2)
      ray.setFromCamera(cursor, plot.camera)
      return ray.intersectObjects(bars)[0]?.object.userData.index ?? null
    }
    const move = (event) => { if (!event.buttons) setHovered(hit(event)) }
    const down = (event) => { pointerStart = [event.clientX, event.clientY] }
    const up = (event) => {
      if (pointerStart && Math.hypot(event.clientX - pointerStart[0], event.clientY - pointerStart[1]) < 5) setSelected(hit(event))
      pointerStart = null
    }
    const leave = () => setHovered(null)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerdown', down)
    element.addEventListener('pointerup', up)
    element.addEventListener('pointerleave', leave)
    plot.render()
    return () => {
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointerup', up)
      element.removeEventListener('pointerleave', leave)
      deleteMeshes(plot.objects)
      plot.labels = []
      labels.replaceChildren()
    }
  }, [points, formatAxis, flat, secondaryLabel, colors])

  const focus = points[hovered ?? selected] ?? null

  return <section className="chart-block" aria-label={title}>
    <div className="chart-heading"><div><h3>{title}</h3><span>{flat ? '2D view' : 'Drag to rotate · Select a bar to inspect'}</span></div>{!flat && <button className="chart-reset" type="button" onClick={() => { view.current?.orbit.reset(); setSelected(null) }}>Reset view</button>}</div>
    {secondaryLabel && <div className="chart-key"><span><i style={{ background: colors.positive }}/>Cash flow</span><span><i style={{ background: colors.discounted }}/>{secondaryLabel}</span></div>}
    <div className="chart-stage" ref={host}>
      {flat ? <FlatChart points={points} selected={selected} onSelect={setSelected} format={format} secondaryLabel={secondaryLabel} colors={colors}/> : <><canvas ref={canvas} role="img" aria-label={`${title}, interactive 3D bar chart`}/><div className="plot-labels" ref={labelLayer} aria-hidden="true"/></>}
      {!points.length && <p className="chart-empty">Add values to see the chart.</p>}
      {focus && <div className="chart-point" aria-live="polite"><span>{focus.label}</span><strong>{secondaryLabel ? 'Cash flow ' : ''}{format(focus.value)}</strong>{Number.isFinite(focus.secondary) && <strong>{secondaryLabel} {format(focus.secondary)}</strong>}</div>}
    </div>
  </section>
}
