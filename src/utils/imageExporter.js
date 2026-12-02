import html2canvas from 'html2canvas'

/**
 * 将指定 DOM 元素完整截取为 PNG 图片并触发浏览器下载。
 * 按元素的完整滚动尺寸渲染，适用于高度超出可视区域的长图导出。
 *
 * @param {HTMLElement} element 需要截图的根元素，通常为页面最外层容器
 * @param {Object} [options] 导出配置
 * @param {string} [options.filename='页面截图'] 下载文件名（不含扩展名）
 * @param {string} [options.backgroundColor='#ffffff'] 图片背景色，深色主题应传入深色背景避免透明底
 * @param {number} [options.scale=2] 渲染倍数，2 可提升文字清晰度
 * @param {(clonedDocument: Document) => void} [options.onClone] 克隆文档回调，可在截图前修改克隆出的 DOM（不影响真实页面）
 * @returns {Promise<void>}
 */
export async function exportElementAsPng(element, options = {}) {
  if (!element) {
    throw new Error('未找到需要截图的页面内容')
  }

  const {
    filename = '页面截图',
    backgroundColor = '#ffffff',
    scale = 2,
    onClone
  } = options

  console.log('📷 [图片导出] 开始生成截图')

  // 以文档完整滚动尺寸作为渲染窗口，保证超出可视区域的内容不会被截断
  const documentElement = element.ownerDocument.documentElement

  const canvas = await html2canvas(element, {
    backgroundColor,
    scale,
    useCORS: true,
    logging: false,
    width: documentElement.scrollWidth,
    height: documentElement.scrollHeight,
    windowWidth: documentElement.scrollWidth,
    windowHeight: documentElement.scrollHeight,
    onclone: onClone
  })

  const blob = await canvasToBlob(canvas)
  downloadBlob(blob, `${sanitizeFilename(filename)}.png`)

  console.log('✅ [图片导出] 截图生成完成')
}

/**
 * 将 canvas 转为 PNG Blob。
 * @param {HTMLCanvasElement} canvas html2canvas 生成的画布
 * @returns {Promise<Blob>}
 */
function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob)
      } else {
        reject(new Error('图片生成失败'))
      }
    }, 'image/png')
  })
}

/**
 * 通过临时链接触发浏览器下载。
 * @param {Blob} blob 图片数据
 * @param {string} filename 下载文件名
 */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  // 延迟释放，避免部分浏览器下载尚未开始就回收 Blob 地址
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * 去掉文件名中各操作系统不允许的字符。
 * @param {string} filename 原始文件名
 * @returns {string}
 */
function sanitizeFilename(filename) {
  return filename.replace(/[\\/:*?"<>|]/g, '_')
}
