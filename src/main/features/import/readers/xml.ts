// XML read with @xmldom/xmldom (the main process has no DOM): the few node fields the readers use.
import { DOMParser } from '@xmldom/xmldom'

export interface XmlNode {
  nodeType: number
  nodeName: string
  nodeValue: string | null
  textContent: string | null
  parentNode: XmlNode | null
  childNodes: ArrayLike<XmlNode>
}

export interface XmlElement extends XmlNode {
  tagName: string
  getAttribute(name: string): string | null
  getElementsByTagName(name: string): ArrayLike<XmlElement>
}

export interface XmlDocument {
  documentElement: XmlElement | null
  getElementsByTagName(name: string): ArrayLike<XmlElement>
}

export const ELEMENT = 1
export const TEXT = 3

/** the document; `errors` collects what the parser reports (nothing is collected when it is left out) */
export function parseXml(xml: string, errors?: unknown[]): XmlDocument {
  const report = (error: unknown) => errors?.push(error)
  const errorHandler = errors ? { warning: report, error: report, fatalError: report } : {}
  return new DOMParser({ errorHandler }).parseFromString(xml, 'text/xml') as unknown as XmlDocument
}

/** the element children of a node */
export const elementsOf = (node: XmlNode): XmlElement[] =>
  Array.from(node.childNodes).filter(child => child.nodeType === ELEMENT) as XmlElement[]
