import React, { useCallback } from 'react'
import { useDropzone } from 'react-dropzone'

interface ImageUploaderProps {
  onImageUpload: (imageUrl: string) => void
}

const ImageUploader: React.FC<ImageUploaderProps> = ({ onImageUpload }) => {
  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (e) => {
        const imageUrl = e.target?.result as string
        onImageUpload(imageUrl)
      }
      reader.readAsDataURL(file)
    }
  }, [onImageUpload])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg']
    },
    maxFiles: 1
  })

  return (
    <div className="card">
      <h2 className="text-xl font-semibold mb-4">上传平面图</h2>
      <p className="text-gray-600 mb-6">
        上传你的场地平面图，可以是正规建筑图，也可以是白纸手绘草图。
      </p>

      <div
        {...getRootProps()}
        className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors ${
          isDragActive
            ? 'border-primary-500 bg-primary-50'
            : 'border-gray-300 hover:border-gray-400'
        }`}
      >
        <input {...getInputProps()} />
        
        <div className="mb-4">
          <svg
            className="mx-auto h-12 w-12 text-gray-400"
            stroke="currentColor"
            fill="none"
            viewBox="0 0 48 48"
          >
            <path
              d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {isDragActive ? (
          <p className="text-primary-600 font-medium">松开鼠标即可上传…</p>
        ) : (
          <>
            <p className="text-gray-600 mb-2">
              <span className="font-medium text-primary-600">点击上传</span> 或将文件拖拽到此处
            </p>
            <p className="text-sm text-gray-500">支持 PNG、JPG，最大 10MB</p>
          </>
        )}
      </div>

      <div className="mt-6 bg-blue-50 rounded-lg p-4">
        <h4 className="font-medium text-blue-900 mb-2">💡 提示：</h4>
        <p className="text-sm text-blue-800">
          为获得最佳效果，请使用能清晰看到场地边界的平面图。
          哪怕是一张白纸上的手绘草图也可以！
        </p>
      </div>
    </div>
  )
}

export default ImageUploader
