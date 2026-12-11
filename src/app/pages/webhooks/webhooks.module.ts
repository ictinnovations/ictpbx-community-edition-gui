import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClientModule } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import {
  NbCardModule, NbButtonModule, NbAlertModule, NbInputModule, NbIconModule,
} from '@nebular/theme';
import { WebhooksComponent } from './webhooks.component';

@NgModule({
  declarations: [WebhooksComponent],
  imports: [
    CommonModule,
    FormsModule,
    HttpClientModule,
    NbCardModule,
    NbButtonModule,
    NbAlertModule,
    NbInputModule,
    NbIconModule,
    RouterModule.forChild([{ path: '', component: WebhooksComponent }]),
  ],
})
export class WebhooksModule {}
