import React, { useEffect, useState } from 'react'

interface Agent {
  name: string
  status: 'ready' | 'busy' | 'error'
}

const AGENT_NAME_CN: Record<string, string> = {
  'Visual Interpreter': '视觉解析员',
  'Layout Planner': '布局规划师',
  'Risk & Flow Expert': '风险与流控专家',
  'Fairness Arbiter': '公平性与补偿仲裁',
}

const STATUS_CN: Record<string, string> = {
  ready: '就绪',
  busy: '忙碌',
  error: '异常',
}

const AgentStatus: React.FC = () => {
  const [agents, setAgents] = useState<Agent[]>([
    { name: 'Visual Interpreter', status: 'ready' },
    { name: 'Layout Planner', status: 'ready' },
    { name: 'Risk & Flow Expert', status: 'ready' },
    { name: 'Fairness Arbiter', status: 'ready' }
  ])
  const [isExpanded, setIsExpanded] = useState(false)

  useEffect(() => {
    // Fetch agent status from backend
    const fetchStatus = async () => {
      try {
        const response = await fetch('/api/agents/status')
        if (response.ok) {
          const data = await response.json()
          setAgents(data.agents)
        }
      } catch (error) {
        // Backend not available, use default
      }
    }

    fetchStatus()
    const interval = setInterval(fetchStatus, 30000) // Update every 30 seconds
    return () => clearInterval(interval)
  }, [])

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ready':
        return 'bg-green-500'
      case 'busy':
        return 'bg-yellow-500'
      case 'error':
        return 'bg-red-500'
      default:
        return 'bg-gray-500'
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 px-3 py-2 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
      >
        <div className="flex -space-x-1">
          {agents.slice(0, 3).map((agent, i) => (
            <div
              key={i}
              className={`w-2 h-2 rounded-full ${getStatusColor(agent.status)} border border-white`}
            />
          ))}
        </div>
        <span className="text-sm font-medium text-gray-700">智能体状态</span>
        <svg
          className={`w-4 h-4 text-gray-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isExpanded && (
        <div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-lg shadow-lg border p-4 z-50">
          <h4 className="font-semibold mb-3 text-gray-900">多智能体系统</h4>
          <div className="space-y-2">
            {agents.map((agent, i) => (
              <div key={i} className="flex items-center justify-between">
                <span className="text-sm text-gray-700">{AGENT_NAME_CN[agent.name] || agent.name}</span>
                <div className="flex items-center gap-2">
                  <div className={`w-2 h-2 rounded-full ${getStatusColor(agent.status)}`} />
                  <span className="text-xs text-gray-500">{STATUS_CN[agent.status] || agent.status}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t text-xs text-gray-500">
            识图由 Claude Opus 驱动，其余智能体由 Claude Sonnet 驱动
          </div>
        </div>
      )}
    </div>
  )
}

export default AgentStatus
