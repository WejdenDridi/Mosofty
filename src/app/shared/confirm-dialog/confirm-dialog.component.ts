import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  standalone: true,
  selector: 'app-confirm-dialog',
  imports: [CommonModule],
  template: `
    <div class="emp-modal-backdrop" (click)="cancel.emit()" role="presentation">
      <div class="glass-card emp-modal confirm-dialog" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
        <button type="button" class="emp-modal-close" (click)="cancel.emit()" aria-label="Close">×</button>
        <div class="confirm-icon" aria-hidden="true">!</div>
        <h2>{{ title }}</h2>
        <p class="confirm-message">{{ message }}</p>
        <div class="emp-modal-actions">
          <button type="button" class="emp-btn-secondary" (click)="cancel.emit()">{{ cancelText }}</button>
          <button type="button" class="emp-btn-primary confirm-button" (click)="confirm.emit()">{{ confirmText }}</button>
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .confirm-dialog {
        width: 100%;
        max-width: 460px;
        padding: 28px 24px 24px;
        text-align: center;
      }
      .confirm-icon {
        width: 72px;
        height: 72px;
        margin: 0 auto 20px;
        border-radius: 50%;
        background: rgba(239, 68, 68, 0.12);
        color: #b91c1c;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 2.2rem;
        font-weight: 800;
      }
      .confirm-message {
        margin: 0 auto;
        max-width: 420px;
        color: var(--text-muted);
        line-height: 1.7;
        font-size: 0.98rem;
      }
      .confirm-button {
        background: linear-gradient(135deg, #f97316, #dc2626);
        color: white;
      }
      .confirm-button:hover {
        filter: brightness(1.05);
      }
    `
  ]
})
export class ConfirmDialogComponent {
  @Input() title = 'Confirm deletion';
  @Input() message = '';
  @Input() confirmText = 'Delete';
  @Input() cancelText = 'Cancel';

  @Output() confirm = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();
}
