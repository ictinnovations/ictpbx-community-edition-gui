import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { NbCardModule, NbButtonModule } from '@nebular/theme';
import { DevelopersComponent } from './developers.component';

@NgModule({
  declarations: [DevelopersComponent],
  imports: [
    CommonModule,
    NbCardModule,
    NbButtonModule,
    RouterModule.forChild([{ path: '', component: DevelopersComponent }]),
  ],
})
export class DevelopersModule {}
