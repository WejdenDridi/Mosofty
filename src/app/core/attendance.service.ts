import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import type { Attendance } from '../models/database.types';

@Injectable({ providedIn: 'root' })
export class AttendanceService {
  private readonly supabase = inject(SupabaseService).client;

  async getTodayAttendance(userId: string): Promise<{ data: Attendance | null; error: Error | null }> {
    const today = new Date().toISOString().split('T')[0];
    const { data, error } = await this.supabase
      .from('attendance')
      .select('*')
      .eq('employee_id', userId)
      .eq('attendance_date', today)
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 is 'No rows returned'
      return { data: null, error: new Error(error.message) };
    }
    return { data: data as Attendance, error: null };
  }

  async checkIn(userId: string): Promise<{ error: Error | null }> {
    const today = new Date().toISOString().split('T')[0];
    const now = new Date().toISOString();

    const { error } = await this.supabase
      .from('attendance')
      .insert({
        employee_id: userId,
        attendance_date: today,
        check_in: now
      });

    return { error: error ? new Error(error.message) : null };
  }

  async checkOut(userId: string): Promise<{ error: Error | null }> {
    const today = new Date().toISOString().split('T')[0];
    const now = new Date().toISOString();

    // First fetch today's attendance to get check_in time
    const { data: todayRecord, error: fetchErr } = await this.getTodayAttendance(userId);
    
    if (fetchErr || !todayRecord) {
      return { error: fetchErr || new Error('No check-in found for today') };
    }

    // Calculate work hours
    const checkInDate = new Date(todayRecord.check_in);
    const checkOutDate = new Date(now);
    const diffMs = checkOutDate.getTime() - checkInDate.getTime();
    const workHours = +(diffMs / (1000 * 60 * 60)).toFixed(2);

    const { error } = await this.supabase
      .from('attendance')
      .update({ check_out: now, work_hours: workHours })
      .eq('id', todayRecord.id);

    return { error: error ? new Error(error.message) : null };
  }
}
