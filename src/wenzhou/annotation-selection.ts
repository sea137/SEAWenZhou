export const annotationDeletedEvent='wenzhou-annotation-deleted'
export function clearDeletedAnnotationSelection(bookId:string){window.getSelection()?.removeAllRanges();window.dispatchEvent(new CustomEvent(annotationDeletedEvent,{detail:{bookId}}))}
