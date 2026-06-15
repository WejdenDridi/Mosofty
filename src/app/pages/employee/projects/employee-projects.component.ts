import { Component, signal } from '@angular/core';

export interface MockProject {
  id: string;
  name: string;
  client: string;
  deadline: string;
  progress: number;
  status: 'active' | 'on-hold' | 'completed';
  team: { name: string; initial: string }[];
  description: string;
}

@Component({
  standalone: true,
  selector: 'app-employee-projects',
  templateUrl: './employee-projects.component.html'
})
export class EmployeeProjectsComponent {
  readonly state = {
    projects: signal<MockProject[]>([
      { id: 'p1', name: 'Website Redesign', client: 'Acme Corp', deadline: 'Dec 1, 2026', progress: 50, status: 'active', team: [{ name: 'Ahmed', initial: 'A' }], description: 'Redesigning the corporate website.' }
    ])
  };
  readonly selected = signal<MockProject | null>(null);

  open(p: MockProject): void {
    this.selected.set(p);
  }

  close(): void {
    this.selected.set(null);
  }

  statusLabel(s: MockProject['status']): string {
    if (s === 'active') return 'Active';
    if (s === 'on-hold') return 'On hold';
    return 'Completed';
  }
}
