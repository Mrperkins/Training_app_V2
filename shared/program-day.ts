// The program day after the one just trained. Finishing a session moves the
// athlete's active program to the next day; after the last day of a week it
// starts the next week, and the final week repeats rather than running past
// the end of the program.

export interface ProgramPosition { currentWeek: number | null; currentDay: number | null }
export interface ProgramShape { daysPerWeek: number; totalWeeks: number }

export function nextProgramDay(current: ProgramPosition, program: ProgramShape): { currentWeek: number; currentDay: number } {
  let nextDay = (current.currentDay ?? 1) + 1;
  let nextWeek = current.currentWeek ?? 1;
  if (nextDay > program.daysPerWeek) {
    nextDay = 1;
    nextWeek = Math.min(nextWeek + 1, program.totalWeeks);
  }
  return { currentWeek: nextWeek, currentDay: nextDay };
}
