import { useState } from 'react'
import ImageUploader from './components/ImageUploader'
import CanvasAnnotator from './components/CanvasAnnotator'
import TeamImporter from './components/TeamImporter'
import LayoutGenerator from './components/LayoutGenerator'
import AgentStatus from './components/AgentStatus'
import HistoryView from './components/HistoryView'
import ExpoPage from './components/ExpoPage'

export interface Annotation {
  id: string
  x: number
  y: number
  type: 'entrance' | 'exit' | 'obstacle'
  label?: string
}

export interface Team {
  name: string
  description: string
  category: string
  videoUrl?: string
}

function App() {
  const [uploadedImage, setUploadedImage] = useState<string | null>(null)
  const [annotations, setAnnotations] = useState<Annotation[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [rules, setRules] = useState<string[]>([])
  const [votingRules, setVotingRules] = useState<string[]>([])
  const [currentStep, setCurrentStep] = useState(1)
  const [view, setView] = useState<'workflow' | 'history'>('workflow')

  const steps = [
    { id: 1, name: '上传平面图', description: '上传你的场地平面图' },
    { id: 2, name: '信息编辑', description: '标明入口、出口与障碍物' },
    { id: 3, name: '导入队伍', description: '导入参展队伍信息' },
    { id: 4, name: '生成报告', description: 'AI 生成最优布局与分析报告' },
  ]

  // 新窗口虚拟游园页面：?expo=<历史记录ID>
  const expoId = new URLSearchParams(window.location.search).get('expo')
  if (expoId) {
    return <ExpoPage id={expoId} />
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">RaceCraft</h1>
              <p className="text-sm text-gray-600">赛事/活动AI运营助手</p>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setView(view === 'history' ? 'workflow' : 'history')}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  view === 'history'
                    ? 'bg-primary-600 text-white'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                🗂️ 历史记录
              </button>
              <AgentStatus />
            </div>
          </div>
        </div>
      </header>

      {view === 'history' ? (
        <main className="max-w-5xl mx-auto px-4 py-8">
          <HistoryView onBack={() => { setCurrentStep(1); setView('workflow') }} />
        </main>
      ) : (
      <>
      {/* Progress Steps */}
      <div className="bg-white border-b">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            {steps.map((step, index) => (
              <div key={step.id} className="flex items-center">
                <div className={`flex items-center justify-center w-10 h-10 rounded-full font-semibold ${
                  currentStep >= step.id 
                    ? 'bg-primary-600 text-white' 
                    : 'bg-gray-200 text-gray-600'
                }`}>
                  {step.id}
                </div>
                <div className="ml-3">
                  <p className="text-sm font-medium text-gray-900">{step.name}</p>
                  <p className="text-xs text-gray-500">{step.description}</p>
                </div>
                {index < steps.length - 1 && (
                  <div className="w-16 h-0.5 bg-gray-200 mx-4" />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-5xl mx-auto px-4 py-8">
        <div className="space-y-6">
          {currentStep === 1 && (
            <ImageUploader
              onImageUpload={(imageUrl) => {
                setUploadedImage(imageUrl)
                setCurrentStep(2)
              }}
            />
          )}

          {currentStep === 2 && uploadedImage && (
            <CanvasAnnotator
              imageUrl={uploadedImage}
              annotations={annotations}
              onAnnotationsChange={setAnnotations}
              onBack={() => setCurrentStep(1)}
              onComplete={() => setCurrentStep(3)}
            />
          )}

          {currentStep === 3 && (
            <TeamImporter
              teams={teams}
              onTeamsChange={setTeams}
              rules={rules}
              onRulesChange={setRules}
              votingRules={votingRules}
              onVotingRulesChange={setVotingRules}
              onBack={() => setCurrentStep(2)}
              onComplete={() => setCurrentStep(4)}
            />
          )}

          {currentStep === 4 && (
            <LayoutGenerator
              annotations={annotations}
              teams={teams}
              rules={[
                ...rules,
                ...votingRules.map((r) => `【投票规则】${r}`)
              ]}
              imageUrl={uploadedImage}
              onBack={() => setCurrentStep(3)}
            />
          )}
        </div>
      </main>
      </>
      )}
    </div>
  )
}

export default App
