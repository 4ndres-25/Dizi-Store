import { useEffect, useState, useMemo } from 'react'
import { useParams } from 'react-router-dom'
import type {Vestido} from '../../types/Vestidos'
import vestidos from '../../data/vestidos.json'
import { infoPrecioCatalogo } from '../../utils/precioCatalogo'
import { formatPrice } from '../../utils/precios'
import styles from './ProductoSeleccionado.module.css'
import TarjetaHome from '../../components/TarjetaHome/Index'
import { ImWhatsapp } from "react-icons/im";
import { IoMdCloseCircleOutline } from "react-icons/io";
import { useRef } from "react";
import Footer from '../../components/Footer/Index'
import { GiDress } from "react-icons/gi";
import { IoColorPalette } from "react-icons/io5";
import { GiRolledCloth } from "react-icons/gi";
import { GiYarn } from "react-icons/gi";
import { GiForearm } from "react-icons/gi";
import { MdOutlineCheckroom } from "react-icons/md";
import NotificacionFavoritos from '../../components/NotificacionFavoritos/Index'

import { TransformWrapper, TransformComponent} from "react-zoom-pan-pinch";
import type { ReactZoomPanPinchRef } from "react-zoom-pan-pinch";

type Props = {}

function ProductoSeleccionado({}: Props) {
    const { slug } = useParams<{ slug: string }>();
    const [datosProducto, setDatosProducto] = useState<Vestido | null>(null)
    const [indexImg, setIndexImg] = useState(0)
    const [modalState, setmodalState] = useState(false)
    const zoomRef = useRef<ReactZoomPanPinchRef | null>(null);
    const [animationImg, setanimationImg] = useState<number>()
    const [notificacionFavoritos, setNotificacionFavoritos] = useState(false)
    const [coincide, setCoincide] = useState<boolean>()
    const [tallas, setTallas] = useState("")

    const [idFavoritos, setidFavoritos] = useState<number[]>(() => {
      const datosLS = localStorage.getItem("Favoritos");
      if (!datosLS) return []; 
      try {
        return JSON.parse(datosLS); 
      } catch {
        return []; 
      }
    });

    useEffect(() => {
      localStorage.setItem("Favoritos", JSON.stringify(idFavoritos ? idFavoritos : []))   
    }, [idFavoritos])

    useEffect(() => {
      if(notificacionFavoritos){
        const timer = setTimeout(() => {
          setNotificacionFavoritos(false)
        }, 4000);
        return () => clearTimeout(timer);
      }
    }, [notificacionFavoritos])
    
    const data: Vestido[] = vestidos;

    useEffect(() => {
        window.scrollTo({ top: 0, behavior: 'instant' });
        const encontrado = data.find(element => element.slug === slug);
        setDatosProducto(encontrado || null);
    }, [slug, data])

    useEffect(() => {
        setIndexImg(0)
        setTallas(datosProducto?.tallas ? datosProducto.tallas.join(" - ") : "")
    }, [datosProducto])
    
    const handleWhatsapp = () => {
        const mensaje = encodeURIComponent(`Hola!😊 Quiero el producto:\n\n${datosProducto?.name}\n\n Producto: https://dizistore.pages.dev/producto/${datosProducto?.slug}`);
        window.open(`https://wa.me/59172234794?text=${mensaje}`, "_blank");
    }

    const showImage = (index : number, key : number) => {
        setIndexImg(index)
        setanimationImg(key)
    }

    const openModalImg = () => {
        setmodalState(!modalState)
        zoomRef.current?.resetTransform(0)
    }

    const funcionFavoritos = (id : number) => {
      setCoincide(idFavoritos.includes(id) ? false : true)
      if(id){
        setidFavoritos(prev => prev.includes(id) ? prev.filter(favid => favid !== id) : [...prev, id])
      }
      setNotificacionFavoritos(true)
    }

    const dataFiltrado = useMemo(() => {
      if (!datosProducto) return [];

      return data
        .filter(item => item.id !== datosProducto.id)
        .map(item => {
          const matches = item.tags.filter(tag => datosProducto.tags.includes(tag)).length;
          return { item, matches };
        })
        .filter(entry => entry.matches > 0)
        .sort((a, b) => b.matches - a.matches)
        .map(entry => entry.item);
    }, [datosProducto, data]);

  const infoPrecio = datosProducto ? infoPrecioCatalogo(datosProducto) : null;
  const productoAgotado = datosProducto?.estado === "Agotado";
  
  return (
    <div className={styles.productoSeleccionado}>
        <NotificacionFavoritos estado={notificacionFavoritos} coincide={coincide}></NotificacionFavoritos>
        <h1 className={styles.productoSeleccionado__h1NameProducto}>{datosProducto?.name}</h1>
        {datosProducto && infoPrecio && infoPrecio.mostrar && (
            infoPrecio.precioAnterior !== null ? (
                <div className={`${styles.productoSeleccionado__precioWrap} ${styles.productoSeleccionado__precioWrapOferta}`}>
                    <div className={`${styles.productoSeleccionado__precioTag} ${styles.productoSeleccionado__precioTagTachado}`}>
                        <span className={`${styles.productoSeleccionado__precioValor} ${styles.productoSeleccionado__precioValorTachado}`}>
                            {formatPrice(infoPrecio.precioAnterior)}
                        </span>
                    </div>
                    <div className={`${styles.productoSeleccionado__precioTag} ${styles.productoSeleccionado__precioTagOferta}`}>
                        <span className={styles.productoSeleccionado__precioValor}>
                            {formatPrice(infoPrecio.precio)}
                        </span>
                    </div>
                </div>
            ) : (
                <div className={styles.productoSeleccionado__precioWrap}>
                    <div className={styles.productoSeleccionado__precioTag}>
                        <span className={styles.productoSeleccionado__precioValor}>
                            {formatPrice(infoPrecio.precio)}
                        </span>
                    </div>
                </div>
            )
        )}
        <div className={styles.productoSeleccionado__filaH3}>
            <h3 className={styles.productoSeleccionado__tallas}> Tallas: {tallas} </h3>
            <h3 className={styles.productoSeleccionado__h2Disponible}>{datosProducto?.estado==="Disponible"? "DISPONIBLE": "AGOTADO"}</h3>
        </div>
        <div className={styles.productoSeleccionado__Secciones}>

            <div className={styles.productoSeleccionado__GrupoImagenes}>

                <div className={styles[`${modalState?"productoSeleccionado__modalImg":"productoSeleccionado__modalImg--off"}`]}>
                    <IoMdCloseCircleOutline className={styles.modalImg__iconClose} onClick={openModalImg}/>
                    <TransformWrapper
                    ref={zoomRef}
                    initialScale={1}
                    centerOnInit={true}
                    >
                        <TransformComponent wrapperStyle={{
                            width: "100%",
                            height: "100%",
                        }}
                        contentStyle={{
                            width: "100%",
                            height: "100%",
                        }}>
                            <img className={styles.productoSeleccionado__ImagenPrincipal} src={datosProducto?.image[indexImg]} alt="Imagen del Producto Seleccionado" loading='lazy' />
                        </TransformComponent>
                    </TransformWrapper>
                </div>
                <div className={styles.productoSeleccionado__ContainerImagenPrincipal}>
                    <img className={styles.productoSeleccionado__ImagenPrincipal} src={datosProducto?.image[indexImg]} alt="Imagen del Producto Seleccionado" onClick={openModalImg} loading='lazy'/>
                    {productoAgotado && (
                        <span className={styles.productoSeleccionado__agotadoRibbon} aria-label="Producto agotado">
                            Agotado
                        </span>
                    )}
                </div>
                <div className={styles.productoSeleccionado__otrasImagenes}>
                    {datosProducto?.image.map((element, key)=>(
                        <div key={key} className={styles.productoSeleccionado__ConImagenCarrusel}>
                            <img className={`${styles["productoSeleccionado__ImagenCarrusel"]} ${animationImg===key? styles["productoSeleccionado__ImagenCarrusel--click"]: ""} ` } src={element} alt="" onClick={()=>showImage(datosProducto.image.indexOf(element), key)} loading='lazy'/>
                        </div>
                    ))}
                </div>
            </div>

            <div className={styles.productoSeleccionado__MasInfo}>
                <div className={styles["productoSeleccionado__wp-container"]}>
                    <label >¿Te interesa este producto? Escríbenos</label>
                    <button className={styles.productoSeleccionado__whatsapp} onClick={handleWhatsapp}>Consultar sobre este producto <ImWhatsapp className={styles["productoSeleccionado__wp-icon"]}/></button>
                </div>
                <h3 className={styles.productoSeleccionado__h3Descripcion}>Descripción</h3>
                <div className={styles.productoSeleccionado__descripcion}>
                    {datosProducto?.descripcion}
                </div>
                <div className={styles.productoSeleccionado__masInformacion}>
                    <h3 className={styles.masInformacion__h3}>Información del producto</h3>
                    <div className={styles.masInformacion__container}>
                        <div className={styles.masInformacion__informacion}>
                            <div className={styles.masInformacion__containerIcon}><GiDress className={styles.masInformacion__icon}/></div> 
                            <p className={styles.masInformacion__p}><strong>Estilo:</strong>  {datosProducto?.largo_del_producto}</p>
                        </div>
                        <div className={styles.masInformacion__informacion}>
                            <div className={styles.masInformacion__containerIcon}><IoColorPalette className={styles.masInformacion__icon}/></div> 
                            <p className={styles.masInformacion__p}><strong>Tono:</strong>  {datosProducto?.tono}</p>
                        </div>
                        <div className={styles.masInformacion__informacion}>
                            <div className={styles.masInformacion__containerIcon}><GiRolledCloth className={styles.masInformacion__icon}/></div> 
                            <p className={styles.masInformacion__p}><strong>Tipo de tela:</strong>  {datosProducto?.tipo_tela}</p>
                        </div>
                        <div className={styles.masInformacion__informacion}>
                            <div className={styles.masInformacion__containerIcon}><MdOutlineCheckroom className={styles.masInformacion__icon}/></div> 
                            <p className={styles.masInformacion__p}><strong>Corte:</strong>  {datosProducto?.corte}</p>
                        </div>
                        <div className={styles.masInformacion__informacion}>
                            <div className={styles.masInformacion__containerIcon}><GiYarn className={styles.masInformacion__icon}/></div> 
                            <p className={styles.masInformacion__p}><strong>Materiales:</strong>  {datosProducto?.materiales?.join(", ")}</p>
                        </div>
                        <div className={styles.masInformacion__informacion}>
                            <div className={styles.masInformacion__containerIcon}><GiForearm className={styles.masInformacion__icon}/></div> 
                            <p className={styles.masInformacion__p}><strong>Mangas:</strong>  {datosProducto?.mangas}</p>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <h3 className={styles.productoSeleccionado__h3ProductoRelacionado}>PRODUCTOS RELACIONADOS</h3>
        <div className={styles.carrusel__container}>
            {dataFiltrado.map((element, key) => {
                const precio = infoPrecioCatalogo(element);
                return (
                <div key={element.id || key} className={styles.carrusel__containerimg}>
                    <TarjetaHome 
                        imagen={element.image[0]} 
                        nombreProducto={element.name} 
                        slug={element.slug}
                        precio={precio.mostrar ? precio.precio : null}
                        precioAnterior={precio.mostrar ? precio.precioAnterior : null}
                        clase='tarjetaHome__container--carrusel'
                        handleFavoritos={()=>funcionFavoritos(element.id)}
                        id={element.id}
                    />
                </div>
                )
            })}
        </div>
        <Footer></Footer>
    </div>
  )
}

export default ProductoSeleccionado