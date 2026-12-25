import { Module } from '@nestjs/common';

import { DOCUMENT_TEXT_EXTRACTORS } from './document-text-extractor';
import { DocumentTextReader } from './document-text.reader';
import { DocxTextExtractor } from './docx-text.extractor';
import { PdfTextExtractor } from './pdf-text.extractor';
import { TxtTextExtractor } from './txt-text.extractor';

@Module({
  providers: [
    TxtTextExtractor,
    DocxTextExtractor,
    PdfTextExtractor,
    {
      provide: DOCUMENT_TEXT_EXTRACTORS,
      useFactory: (txt: TxtTextExtractor, docx: DocxTextExtractor, pdf: PdfTextExtractor) => [
        txt,
        docx,
        pdf,
      ],
      inject: [TxtTextExtractor, DocxTextExtractor, PdfTextExtractor],
    },
    DocumentTextReader,
  ],
  exports: [DocumentTextReader, DOCUMENT_TEXT_EXTRACTORS],
})
export class DocumentsModule {}
