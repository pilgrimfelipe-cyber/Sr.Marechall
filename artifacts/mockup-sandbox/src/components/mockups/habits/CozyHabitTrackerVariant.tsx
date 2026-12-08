import React, { useState } from 'react';
import { 
  CheckCircle2, 
  Flag, 
  Star, 
  BookOpen, 
  Activity, 
  Dumbbell,
  Coffee,
  BrainCircuit,
  CloudSun
} from 'lucide-react';
import './CozyHabitTracker.css';

// Mock Data
const MOCK_HABITS = [
  { id: 1, title: 'Morning Pages', streak: 12, icon: BookOpen, color: 'var(--ch-accent-yellow)' },
  { id: 2, title: 'Drink 2L Water', streak: 45, icon: Coffee, color: 'var(--ch-accent-blue)' },
  { id: 3, title: '30m Walk', streak: 3, icon: Activity, color: 'var(--ch-accent-green)' },
  { id: 4, title: 'Meditation', streak: 8, icon: BrainCircuit, color: 'var(--ch-accent-red)' },
  { id: 5, title: 'Lift Weights', streak: 1, icon: Dumbbell, color: 'var(--ch-accent-blue)' },
];

const MOCK_GOALS = [
  { id: 1, title: 'Read 24 Books', category: 'Mind', progress: 65, color: 'var(--ch-accent-yellow)' },
  { id: 2, title: 'Run 10k', category: 'Health', progress: 30, color: 'var(--ch-accent-green)' },
  { id: 3, title: 'Learn Spanish', category: 'Growth', progress: 12, color: 'var(--ch-accent-red)' },
  { id: 4, title: 'Save $5k', category: 'Finance', progress: 85, color: 'var(--ch-accent-blue)' },
];

export default function CozyHabitTrackerVariant() {
  const [completedHabits, setCompletedHabits] = useState<number[]>([2, 4]);

  const toggleHabit = (id: number) => {
    setCompletedHabits(prev => 
      prev.includes(id) ? prev.filter(h => h !== id) : [...prev, id]
    );
  };

  const CircularProgress = ({ progress, color, size = 'md' }: { progress: number, color: string, size?: 'md' | 'lg' }) => {
    const isLg = size === 'lg';
    const dim = isLg ? 80 : 56;
    const radius = isLg ? 32 : 20;
    const center = dim / 2;
    const strokeWidthBg = isLg ? 6 : 4;
    const strokeWidthFg = isLg ? 8 : 5;
    const fontSize = isLg ? 'text-sm' : 'text-[10px]';
  
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (progress / 100) * circumference;
  
    return (
      <div className="relative flex items-center justify-center" style={{ width: dim, height: dim }}>
        <svg className="transform -rotate-90" width={dim} height={dim}>
          <circle
            cx={center}
            cy={center}
            r={radius}
            stroke="var(--ch-ink)"
            strokeWidth={strokeWidthBg}
            fill="transparent"
            className="opacity-10"
          />
          <circle
            cx={center}
            cy={center}
            r={radius}
            stroke={color}
            strokeWidth={strokeWidthFg}
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
          />
        </svg>
        <span className={`absolute cozy-mono font-bold text-[var(--ch-ink)] ${fontSize}`}>
          {progress}%
        </span>
      </div>
    );
  };

  return (
    <div className="cozy-habit-tracker max-w-md mx-auto w-full relative overflow-x-hidden pb-24">
      {/* Bento Header */}
      <header className="px-6 pt-12 pb-6 relative z-10">
        <div className="grid grid-cols-2 gap-4">
          {/* Left Panel: Identity & Level */}
          <div className="cozy-card p-5 flex flex-col justify-between" style={{ backgroundColor: 'var(--ch-accent-yellow)' }}>
            <div>
              <p className="text-[var(--ch-ink)] opacity-80 text-xs font-medium mb-1 uppercase tracking-wider cozy-mono">
                Good morning,
              </p>
              <h1 className="cozy-heading text-2xl font-bold leading-tight mb-6 text-[var(--ch-ink)]">
                Explorer
              </h1>
            </div>
            <div className="flex items-center justify-between bg-white/60 px-3 py-2 rounded-xl border-2 border-[var(--ch-ink)]">
              <span className="cozy-mono font-bold text-sm text-[var(--ch-ink)]">Lvl 14</span>
              <Star size={16} className="fill-[var(--ch-ink)] text-[var(--ch-ink)]" />
            </div>
          </div>
          
          {/* Right Panel: Stats Stack */}
          <div className="flex flex-col gap-4">
            <div className="cozy-stat-card p-4 flex items-center justify-between bg-[var(--ch-card)] h-full">
              <div>
                <p className="text-[var(--ch-ink-muted)] text-[10px] uppercase font-bold tracking-widest mb-1">Today</p>
                <p className="cozy-mono font-bold text-sm">Oct 12</p>
              </div>
              <div className="w-10 h-10 rounded-full border-2 border-[var(--ch-ink)] bg-[var(--ch-accent-blue)] flex items-center justify-center">
                <CloudSun size={18} className="text-white" />
              </div>
            </div>
            
            <div className="cozy-stat-card p-4 flex items-center justify-between bg-[var(--ch-card)] h-full">
              <div>
                <p className="text-[var(--ch-ink-muted)] text-[10px] uppercase font-bold tracking-widest mb-1">Quests</p>
                <p className="cozy-mono font-bold text-xl leading-none">{completedHabits.length}/{MOCK_HABITS.length}</p>
              </div>
              <div className="w-10 h-10 rounded-full border-2 border-[var(--ch-ink)] bg-[var(--ch-accent-green)] flex items-center justify-center">
                <CheckCircle2 size={20} className="text-[var(--ch-ink)]" />
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="space-y-10">
        
        {/* Horizontal Quests */}
        <section>
          <div className="px-6 mb-4 flex justify-between items-end">
            <h2 className="cozy-heading text-2xl font-bold flex items-center gap-3">
              <span className="inline-block w-8 h-1 bg-[var(--ch-ink)]"></span>
              Today's Quests
            </h2>
            <span className="text-[var(--ch-ink-muted)] cozy-mono text-xs font-bold uppercase tracking-widest">
              Swipe
            </span>
          </div>
          
          <div className="flex overflow-x-auto gap-4 px-6 pb-4 pt-2 -mx-2 [&::-webkit-scrollbar]:hidden snap-x snap-mandatory">
            {MOCK_HABITS.map((habit) => {
              const isCompleted = completedHabits.includes(habit.id);
              const Icon = habit.icon;
              
              return (
                <button
                  key={habit.id}
                  onClick={() => toggleHabit(habit.id)}
                  className={`cozy-card snap-start flex-shrink-0 w-36 p-5 flex flex-col items-center text-center relative transition-all duration-200 ${
                    isCompleted ? 'bg-[var(--ch-bg)] opacity-80 shadow-[2px_2px_0px_var(--ch-ink)] translate-y-[2px] translate-x-[2px]' : 'bg-[var(--ch-card)] hover:-translate-y-1'
                  }`}
                >
                  <div className="absolute top-2 right-2 flex items-center gap-1 bg-white border-2 border-[var(--ch-ink)] rounded-full px-1.5 py-0.5 z-10 shadow-[1px_1px_0px_var(--ch-ink)]">
                    <span className="cozy-mono text-[10px] font-bold">{habit.streak}</span>
                    <Star size={10} className="fill-[var(--ch-accent-yellow)] text-[var(--ch-accent-yellow)]" />
                  </div>
                  
                  <div 
                    className="w-16 h-16 rounded-full border-2 border-[var(--ch-ink)] flex items-center justify-center mb-4 transition-colors duration-200"
                    style={{ backgroundColor: isCompleted ? habit.color : 'transparent' }}
                  >
                    {isCompleted ? (
                      <CheckCircle2 size={32} className="text-[var(--ch-ink)]" />
                    ) : (
                      <Icon size={32} className="text-[var(--ch-ink)]" />
                    )}
                  </div>
                  
                  <h3 className={`font-bold text-sm leading-tight ${isCompleted ? 'line-through text-[var(--ch-ink-muted)]' : 'text-[var(--ch-ink)]'}`}>
                    {habit.title}
                  </h3>
                </button>
              );
            })}
          </div>
        </section>

        {/* Grid Expeditions */}
        <section className="px-6">
          <h2 className="cozy-heading text-2xl font-bold mb-6 flex items-center gap-3">
            <span className="inline-block w-8 h-1 bg-[var(--ch-ink)]"></span>
            Active Expeditions
          </h2>
          
          <div className="grid grid-cols-2 gap-4">
            {MOCK_GOALS.map((goal) => (
              <div key={goal.id} className="cozy-card p-5 flex flex-col items-center text-center relative">
                <div className="mb-4">
                  <CircularProgress progress={goal.progress} color={goal.color} size="lg" />
                </div>
                
                <h3 className="font-bold text-[15px] mb-3 leading-tight flex-1 flex items-center">{goal.title}</h3>
                
                <span 
                  className="w-full border-t-2 border-[var(--ch-ink)] pt-3 text-[10px] font-bold uppercase tracking-widest"
                  style={{ color: goal.color === 'var(--ch-accent-yellow)' ? 'var(--ch-accent-red)' : goal.color }}
                >
                  {goal.category}
                </span>
                
                <div 
                  className="absolute -top-3 -left-3 w-8 h-8 rounded-full border-2 border-[var(--ch-ink)] flex items-center justify-center bg-white shadow-[2px_2px_0px_var(--ch-ink)]"
                >
                  <Flag size={14} className="text-[var(--ch-ink)]" />
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
