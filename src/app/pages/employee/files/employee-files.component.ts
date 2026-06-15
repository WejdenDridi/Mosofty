import { Component, computed, signal } from '@angular/core';

export interface MockFile {
  id: string;
  name: string;
  ext: string;
  size: string;
  uploadedAt: string;
}

@Component({
  standalone: true,
  selector: 'app-employee-files',
  templateUrl: './employee-files.component.html'
})
export class EmployeeFilesComponent {
  readonly search = signal('');
  
  readonly files = signal<MockFile[]>([
    { id: 'f1', name: 'Onboarding_Guide.pdf', ext: 'pdf', size: '2.4 MB', uploadedAt: '10:00 AM' },
    { id: 'f2', name: 'Design_Assets.zip', ext: 'zip', size: '14.5 MB', uploadedAt: 'Yesterday' },
    { id: 'f3', name: 'Quarterly_Report.xlsx', ext: 'xlsx', size: '1.2 MB', uploadedAt: 'Nov 12' }
  ]);

  readonly filtered = computed(() => {
    const q = this.search().trim().toLowerCase();
    const list = this.files();
    if (!q) return list;
    return list.filter((f) => f.name.toLowerCase().includes(q));
  });

  onUploadPick(ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) {
      const ext = file.name.split('.').pop() || 'file';
      const newFile: MockFile = {
        id: 'f' + Date.now(),
        name: file.name,
        ext,
        size: (file.size / 1024 / 1024).toFixed(1) + ' MB',
        uploadedAt: 'Just now'
      };
      this.files.update(list => [newFile, ...list]);
    }
    input.value = '';
  }

  triggerPick(input: HTMLInputElement): void {
    input.click();
  }
}
