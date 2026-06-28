import { useEffect, useState } from 'react'
import VirtualExpo from './VirtualExpo'

interface ExpoPageProps {
  id: string
}

// 独立的虚拟游园页面：通过 URL 参数 ?expo=<历史记录ID> 在新窗口打开。
const ExpoPage: React.FC<ExpoPageProps> = ({ id }) => {
  const [record, setRecord] = useState<any>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')

  useEffect(() => {
    fetch(`/api/history/${id}`)
      .then((res) => {
        if (!res.ok) throw new Error('not found')
        return res.json()
      })
      .then((data) => {
        setRecord(data)
        setStatus('ok')
        if (data?.title) document.title = `${data.title} · 虚拟游园`
      })
      .catch(() => setStatus('error'))
  }, [id])

  if (status === 'loading') {
    return <div className="min-h-screen flex items-center justify-center text-gray-500">虚拟游园加载中…</div>
  }
  if (status === 'error' || !record) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-gray-500 gap-2">
        <p className="text-4xl">🚫</p>
        <p>未找到该虚拟游园方案</p>
      </div>
    )
  }

  return (
    <VirtualExpo
      assignments={record.layout?.assignments ?? []}
      teams={record.teams ?? []}
    />
  )
}

export default ExpoPage
