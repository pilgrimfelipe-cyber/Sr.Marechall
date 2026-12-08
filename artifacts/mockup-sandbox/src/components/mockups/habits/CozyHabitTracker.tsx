import React, { useState } from 'react';
import { 
  CheckCircle2, 
  Circle, 
  Flag, 
  Sun, 
  Star, 
  BookOpen, 
  Activity, 
  Globe,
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
];

export default function CozyHabitTracker() {
  const [completedHabits, setCompletedHabits] = useState<number[]>([2, 4]);

  const toggleHabit = (id: number) => {
    setCompletedHabits(prev => 
      prev.includes(id) ? prev.filter(h => h !== id) : [...prev, id]
    );
  };

  const CircularProgress = ({ progress, color }: { progress: number, color: string }) => {
    const radius = 20;
    const circumference = 2 * Math.PI * radius;
    const strokeDashoffset = circumference - (progress / 100) * circumference;

    return (
      <div className="relative flex items-center justify-center w-14 h-14">
        <svg className="transform -rotate-90 w-14 h-14">
          <circle
            cx="28"
            cy="28"
            r={radius}
            stroke="var(--ch-ink)"
            strokeWidth="4"
            fill="transparent"
            className="opacity-10"
          />
          <circle
            cx="28"
            cy="28"
            r={radius}
            stroke={color}
            strokeWidth="5"
            fill="transparent"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
          />
        </svg>
        <span className="absolute cozy-mono text-[10px] font-bold text-[var(--ch-ink)]">
          {progress}%
        </span>
      </div>
    );
  };

  return (
    <div className="cozy-habit-tracker max-w-md mx-auto w-full relative overflow-x-hidden">
      {/* Header */}
      <header className="px-6 pt-12 pb-8 relative z-10 border-b-2 border-[var(--ch-ink)] bg-[var(--ch-card)]">
        <div className="flex justify-between items-start mb-6">
          <div>
            <p className="text-[var(--ch-ink-muted)] text-sm font-medium mb-1 uppercase tracking-wider cozy-mono">
              Good morning,
            </p>
            <h1 className="cozy-heading text-4xl font-bold leading-none mb-2">
              Explorer
            </h1>
            <p className="text-[var(--ch-ink-muted)] text-sm font-medium">
              Thursday, October 12
            </p>
          </div>
          <div className="cozy-badge bg-[var(--ch-accent-yellow)] px-3 py-2 flex flex-col items-center justify-center rotate-3">
            <span className="text-xl leading-none block">14</span>
            <span className="text-[10px] uppercase tracking-widest mt-0.5">Lvl</span>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-4 gap-3 mt-8">
          <div className="cozy-stat-card p-3 flex flex-col items-center justify-center text-center">
            <CheckCircle2 size={20} className="mb-2 text-[var(--ch-accent-green)]" />
            <span className="cozy-mono font-bold text-lg leading-none">{completedHabits.length}/{MOCK_HABITS.length}</span>
            <span className="text-[10px] text-[var(--ch-ink-muted)] uppercase tracking-wider mt-1 font-bold">Habits</span>
          </div>
          <div className="cozy-stat-card p-3 flex flex-col items-center justify-center text-center">
            <Flag size={20} className="mb-2 text-[var(--ch-accent-red)]" />
            <span className="cozy-mono font-bold text-lg leading-none">{MOCK_GOALS.length}</span>
            <span className="text-[10px] text-[var(--ch-ink-muted)] uppercase tracking-wider mt-1 font-bold">Goals</span>
          </div>
          <div className="cozy-stat-card p-3 flex flex-col items-center justify-center text-center">
            <CloudSun size={20} className="mb-2 text-[var(--ch-accent-blue)]" />
            <span className="cozy-heading font-bold text-sm leading-none mt-1">Good</span>
            <span className="text-[10px] text-[var(--ch-ink-muted)] uppercase tracking-wider mt-1 font-bold">Mood</span>
          </div>
          <div className="cozy-stat-card p-3 flex flex-col items-center justify-center text-center">
            <Star size={20} className="mb-2 text-[var(--ch-accent-yellow)]" />
            <span className="cozy-mono font-bold text-lg leading-none">2.4k</span>
            <span className="text-[10px] text-[var(--ch-ink-muted)] uppercase tracking-wider mt-1 font-bold">XP</span>
          </div>
        </div>
      </header>

      <main className="px-6 py-8 space-y-10 pb-24">
        
        {/* Today's Habits */}
        <section>
          <h2 className="cozy-heading text-2xl font-bold mb-4 flex items-center gap-3">
            <span className="inline-block w-8 h-1 bg-[var(--ch-ink)]"></span>
            Today's Quests
          </h2>
          
          <div className="cozy-card bg-[var(--ch-card)] overflow-hidden">
            {MOCK_HABITS.map((habit, idx) => {
              const isCompleted = completedHabits.includes(habit.id);
              const Icon = habit.icon;
              
              return (
                <button
                  key={habit.id}
                  onClick={() => toggleHabit(habit.id)}
                  className={`w-full flex items-center p-4 text-left transition-colors duration-200 ${
                    idx !== MOCK_HABITS.length - 1 ? 'border-b-2 border-[var(--ch-ink)]' : ''
                  } ${isCompleted ? 'bg-[var(--ch-bg)] opacity-70' : 'hover:bg-gray-50'}`}
                >
                  <div 
                    className="w-10 h-10 rounded-xl border-2 border-[var(--ch-ink)] flex items-center justify-center mr-4 transition-transform duration-200"
                    style={{ backgroundColor: isCompleted ? 'transparent' : habit.color }}
                  >
                    {isCompleted ? (
                      <CheckCircle2 size={24} className="text-[var(--ch-ink)]" />
                    ) : (
                      <Icon size={20} className="text-[var(--ch-ink)]" />
                    )}
                  </div>
                  
                  <div className="flex-1">
                    <h3 className={`font-bold text-lg ${isCompleted ? 'line-through text-[var(--ch-ink-muted)]' : 'text-[var(--ch-ink)]'}`}>
                      {habit.title}
                    </h3>
                  </div>
                  
                  <div className="flex items-center gap-1 text-[var(--ch-ink-muted)]">
                    <span className="cozy-mono font-bold text-sm">{habit.streak}</span>
                    <Star size={14} className={isCompleted ? "fill-[var(--ch-accent-yellow)] text-[var(--ch-accent-yellow)]" : ""} />
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Active Goals */}
        <section>
          <h2 className="cozy-heading text-2xl font-bold mb-4 flex items-center gap-3">
            <span className="inline-block w-8 h-1 bg-[var(--ch-ink)]"></span>
            Active Expeditions
          </h2>
          
          <div className="flex flex-col gap-4">
            {MOCK_GOALS.map((goal) => (
              <div key={goal.id} className="cozy-card p-4 flex items-center">
                <div className="mr-4">
                  <CircularProgress progress={goal.progress} color={goal.color} />
                </div>
                
                <div className="flex-1">
                  <h3 className="font-bold text-lg mb-1">{goal.title}</h3>
                  <span className="inline-block border-2 border-[var(--ch-ink)] bg-white px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider">
                    {goal.category}
                  </span>
                </div>
                
                <div className="w-8 h-8 rounded-full border-2 border-[var(--ch-ink)] flex items-center justify-center -rotate-45 hover:bg-[var(--ch-ink)] hover:text-white transition-colors cursor-pointer">
                  <span className="font-bold">→</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
